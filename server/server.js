'use strict';
const path = require('node:path');
const crypto = require('node:crypto');
const { AsyncLocalStorage } = require('node:async_hooks');
const express = require('express');
const multer = require('multer');
const AdmZip = require('adm-zip');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const app = express();
const ROOT = path.resolve(__dirname, '..');
const serverContext = new AsyncLocalStorage();
const serverProfiles = [
  { id: 'server1', name: (process.env.GITHUB_SERVER_1_NAME || 'Server 1').trim(), repoSlug: (process.env.GITHUB_REPO_1 || 'MAYURESH-300/Android-Studio-web-version').trim(), token: (process.env.GITHUB_TOKEN_1 || '').trim() },
  { id: 'server2', name: (process.env.GITHUB_SERVER_2_NAME || 'Server 2').trim(), repoSlug: (process.env.GITHUB_REPO_2 || '').trim(), token: (process.env.GITHUB_TOKEN_2 || '').trim() }
];
function profileConfigured(profile) { return Boolean(profile && profile.repoSlug && profile.repoSlug.split('/').length === 2 && profile.token && profile.token !== 'PASTE_YOUR_NEW_GITHUB_TOKEN_HERE'); }
function getProfile(id) { return serverProfiles.find(profile => profile.id === id) || serverProfiles[0]; }
function currentProfile() { return serverContext.getStore() || serverProfiles[0]; }
function profileOwnerRepo(profile = currentProfile()) { const [owner, repo] = (profile.repoSlug || '').split('/'); return { owner, repo }; }
let autoServerCursor = -1;
function chooseProfile(requestedId) {
  if (requestedId && requestedId !== 'auto') return getProfile(requestedId);
  const available = serverProfiles.filter(profileConfigured);
  if (!available.length) return serverProfiles[0];
  autoServerCursor = (autoServerCursor + 1) % available.length;
  return available[autoServerCursor];
}
const BASE_BRANCH = process.env.GITHUB_BASE_BRANCH || 'main';
const WORKFLOW = 'build_apk.yml';
const PORT = Number(process.env.PORT || 8787);
const MAX_UPLOAD_MB = Math.min(100, Math.max(1, Number(process.env.MAX_UPLOAD_MB || 50)));
const API = 'https://api.github.com';
const builds = new Map();
const authFailures = new Map();
const buildStarts = new Map();
const uploads = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 1 } });

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
const allowedOrigin = (process.env.WEB_ORIGIN || '').trim();
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (!allowedOrigin || !origin || origin === allowedOrigin) {
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Build-Access, X-Build-Server');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use((req, res, next) => {
  const runMatch = req.path.match(/^\/api\/build\/(\d+)/);
  const remembered = runMatch ? builds.get(String(runMatch[1])) : null;
  const requestedId = req.get('X-Build-Server') || (req.path === '/api/build' ? req.body?.serverId : '') || '';
  const profile = remembered ? getProfile(remembered.serverId) : chooseProfile(requestedId || 'server1');
  req.selectedBuildServer = profile.id;
  serverContext.run(profile, next);
});
function requireGitHubConfig(_req, res, next) {
  const profile = currentProfile();
  const { owner, repo } = profileOwnerRepo(profile);
  if (!owner || !repo || !profile.token || profile.repoSlug.split('/').length !== 2 || profile.token === 'PASTE_YOUR_NEW_GITHUB_TOKEN_HERE') {
    return res.status(503).json({ error: `${profile.name} is not configured. Set ${profile.id === 'server2' ? 'GITHUB_SERVER_2_NAME, GITHUB_REPO_2 and GITHUB_TOKEN_2' : 'GITHUB_SERVER_1_NAME, GITHUB_REPO_1 and GITHUB_TOKEN_1'} in the project-root .env, then restart the server.` });
  }
  next();
}
function ghHeaders(extra = {}) {
  const profile = currentProfile();
  return { Authorization: `Bearer ${profile.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...extra };
}
async function gh(url, options = {}) {
  const response = await fetch(url.startsWith('http') ? url : `${API}${url}`, { ...options, headers: ghHeaders(options.headers || {}) });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    const error = new Error(`GitHub API HTTP ${response.status}${detail ? `: ${detail.slice(0, 900)}` : ''}`);
    error.status = response.status;
    throw error;
  }
  if (response.status === 204) return null;
  const type = response.headers.get('content-type') || '';
  if (type.includes('application/json')) return response.json();
  return response;
}
function repoPath(p) { const { owner, repo } = profileOwnerRepo(); return `/repos/${owner}/${repo}${p}`; }
function safeZipName(name) {
  const normalized = String(name || '').replaceAll('\\', '/');
  if (!normalized || normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized) || normalized.split('/').some(part => part === '..')) throw new Error(`Unsafe ZIP path: ${name}`);
  return normalized;
}
function inspectZip(buffer) {
  const zip = new AdmZip(buffer);
  const entries = zip.getEntries();
  if (!entries.length) throw new Error('The uploaded ZIP is empty.');
  if (entries.length > 50000) throw new Error('ZIP contains too many files (maximum 50,000).');
  let expanded = 0;
  for (const entry of entries) {
    safeZipName(entry.entryName);
    if (!entry.isDirectory) {
      expanded += entry.header.size || 0;
      if (expanded > 2 * 1024 * 1024 * 1024) throw new Error('Expanded ZIP exceeds the 2 GiB safety limit.');
    }
  }
  return zip;
}
// The user's unchanged workflow runs ./gradlew from the checkout root. If the
// imported project ZIP has one wrapper directory, flatten that directory for
// the build copy only, so settings.gradle and gradlew land at the checkout root.
function normalizeProjectZip(buffer) {
  const zip = inspectZip(buffer);
  const files = zip.getEntries().filter(entry => !entry.isDirectory);
  const names = files.map(entry => safeZipName(entry.entryName));
  if (names.some(name => !name.includes('/') && /^settings\.gradle(?:\.kts)?$/i.test(name))) {
    return { buffer, flattened: false };
  }
  const settings = names
    .filter(name => /(?:^|\/)settings\.gradle(?:\.kts)?$/i.test(name))
    .sort((a, b) => a.split('/').length - b.split('/').length)[0];
  if (!settings) return { buffer, flattened: false };
  const prefix = settings.slice(0, settings.lastIndexOf('/') + 1);
  if (!prefix || !names.every(name => name.startsWith(prefix))) {
    return { buffer, flattened: false };
  }
  const normalized = new AdmZip();
  for (const entry of files) {
    const name = safeZipName(entry.entryName).slice(prefix.length);
    if (name) normalized.addFile(name, entry.getData(), entry.comment || '');
  }
  const flattenedNames = normalized.getEntries().filter(entry => !entry.isDirectory).map(entry => entry.entryName);
  if (!flattenedNames.some(name => !name.includes('/') && /^settings\.gradle(?:\.kts)?$/i.test(name))) {
    return { buffer, flattened: false };
  }
  return { buffer: normalized.toBuffer(), flattened: true };
}
async function githubJson(url, options) { return gh(url, options); }
async function createBuildBranch(runKey, zipBuffer) {
  const ref = await githubJson(repoPath(`/git/ref/heads/${encodeURIComponent(BASE_BRANCH)}`));
  const branch = `web-build-${runKey}`;
  await githubJson(repoPath('/git/refs'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: ref.object.sha }) });
  const zipPath = 'workspace/project.zip';
  // A fresh temporary branch inherits files from the base branch. If the
  // repository already contains workspace/project.zip, GitHub's Contents API
  // requires the existing blob SHA on PUT; omitting it produces HTTP 422
  // ("sha" wasn't supplied). Look up the file on this branch and
  // include sha only when the file already exists.
  let existingSha;
  try {
    const existing = await githubJson(repoPath(`/contents/${zipPath}?ref=${encodeURIComponent(branch)}`));
    if (existing && existing.sha) existingSha = existing.sha;
  } catch (error) {
    if (error.status !== 404) throw error;
  }
  const payload = { message: `Upload web build input ${runKey}`, content: zipBuffer.toString('base64'), branch };
  if (existingSha) payload.sha = existingSha;
  await githubJson(repoPath(`/contents/${zipPath}`), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  return { branch, zipPath };
}
async function ensureWorkflowAvailable() {
  try {
    const workflow = await githubJson(repoPath(`/actions/workflows/${encodeURIComponent(WORKFLOW)}`));
    if (workflow.state && workflow.state !== 'active') {
      throw new Error(`GitHub Actions workflow '${WORKFLOW}' is ${workflow.state}. Enable it in the target repository.`);
    }
    return workflow;
  } catch (error) {
    if (error.status === 404) {
      const diagnostic = new Error(`GitHub returned HTTP 404 for workflow '${WORKFLOW}'. Commit .github/workflows/${WORKFLOW} to the DEFAULT BRANCH of ${currentProfile().repoSlug} first. Also verify the server token can access this repository and has Actions: read/write and Contents: read/write permissions. The workflow must exist on the default branch before workflow_dispatch can be called.`);
      diagnostic.status = 404;
      throw diagnostic;
    }
    throw error;
  }
}
async function dispatchWorkflow(branch) {
  // The workflow supplied by the user declares no workflow_dispatch inputs.
  // Dispatch only the ref so the unchanged YAML can checkout workspace/project.zip.
  await githubJson(repoPath(`/actions/workflows/${encodeURIComponent(WORKFLOW)}/dispatches`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: branch })
  });
}
async function findRun(branch) {
  const data = await githubJson(repoPath(`/actions/workflows/${encodeURIComponent(WORKFLOW)}/runs?branch=${encodeURIComponent(branch)}&event=workflow_dispatch&per_page=10`));
  return (data.workflow_runs || []).find(run => run.head_branch === branch) || null;
}
async function getRunEventually(branch) {
  for (let i = 0; i < 30; i++) {
    const run = await findRun(branch);
    if (run) return run;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('Workflow was dispatched but GitHub did not return its run within 30 seconds. Open Actions and check whether the workflow file is enabled.');
}
async function deleteBuildBranch(branch) {
  try { await githubJson(repoPath(`/git/refs/heads/${encodeURIComponent(branch)}`), { method: 'DELETE' }); } catch (e) { console.warn('Temporary build branch cleanup failed:', e.message); }
}
async function runDetails(runId) {
  const [run, jobs] = await Promise.all([
    githubJson(repoPath(`/actions/runs/${runId}`)),
    githubJson(repoPath(`/actions/runs/${runId}/jobs?per_page=100`))
  ]);
  // Artifact metadata is only needed once a run is complete. Avoid spending an
  // extra GitHub API request on every live progress refresh.
  const artifacts = run.status === 'completed'
    ? await githubJson(repoPath(`/actions/runs/${runId}/artifacts?per_page=100`))
    : { artifacts: [] };
  return {
    id: run.id, runNumber: run.run_number, status: run.status, conclusion: run.conclusion,
    title: run.display_title || run.name, branch: run.head_branch, createdAt: run.created_at,
    updatedAt: run.updated_at, htmlUrl: run.html_url,
    jobs: (jobs.jobs || []).map(job => ({ id: job.id, name: job.name, status: job.status, conclusion: job.conclusion, steps: (job.steps || []).map(s => ({ name: s.name, number: s.number, status: s.status, conclusion: s.conclusion })) })),
    artifacts: (artifacts.artifacts || []).filter(a => !a.expired).map(a => ({ id: a.id, name: a.name, size: a.size_in_bytes, expired: a.expired }))
  };
}

app.get('/api/servers', (_req, res) => res.json({ servers: serverProfiles.map(profile => ({ id: profile.id, name: profile.name, configured: profileConfigured(profile), repository: profile.repoSlug || null })), autoSwitch: true }));
app.get('/api/health', (_req, res) => res.json({ ok: true, githubConfigured: serverProfiles.some(profileConfigured), repository: currentProfile().repoSlug, servers: serverProfiles.map(profile => ({ id: profile.id, name: profile.name, configured: profileConfigured(profile) })) }));
app.post('/api/build', requireGitHubConfig, uploads.single('projectZip'), async (req, res) => {
  let branch = null;
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const startWindow = buildStarts.get(clientIp) || { count: 0, start: Date.now() };
  if (Date.now() - startWindow.start > 60 * 60 * 1000) { startWindow.count = 0; startWindow.start = Date.now(); }
  if (startWindow.count >= 20) return res.status(429).json({ error: 'Build limit reached for this IP (20 builds/hour). Try again later.' });
  startWindow.count += 1; buildStarts.set(clientIp, startWindow);
  try {
    if (!req.file) return res.status(400).json({ error: 'Upload the current project ZIP as projectZip.' });
    // This unchanged workflow runs assembleDebug only. Do not dispatch unsupported inputs.
    const variant = 'debug';
    const normalizedZip = normalizeProjectZip(req.file.buffer);
    await ensureWorkflowAvailable();
    const runKey = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const created = await createBuildBranch(runKey, normalizedZip.buffer);
    branch = created.branch;
    await dispatchWorkflow(created.branch);
    const run = await getRunEventually(created.branch);
    builds.set(String(run.id), { branch, createdAt: Date.now(), cleaned: false, serverId: currentProfile().id });
    res.status(202).json({ runId: run.id, runUrl: run.html_url, branch, variant, serverId: currentProfile().id, serverName: currentProfile().name, message: `Current edited project ZIP uploaded to temporary branch; GitHub Actions started${normalizedZip.flattened ? ' (single wrapper folder flattened)' : ''}. This workflow builds Debug only.` });
  } catch (error) {
    if (branch) await deleteBuildBranch(branch);
    console.error('Build start failed:', error);
    res.status(error.status || 500).json({ error: error.message || 'Could not start GitHub Actions build.' });
  }
});
app.get('/api/build/:runId', requireGitHubConfig, async (req, res) => {
  try {
    if (!/^\d+$/.test(req.params.runId)) return res.status(400).json({ error: 'Invalid run ID.' });
    const details = await runDetails(req.params.runId);
    const state = builds.get(String(details.id));
    if (details.status === 'completed' && state && !state.cleaned) {
      state.cleaned = true;
      setTimeout(() => deleteBuildBranch(state.branch), 1500).unref?.();
    }
    res.json(details);
  } catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});
app.post('/api/build/:runId/cancel', requireGitHubConfig, async (req, res) => {
  try {
    const runId = String(req.params.runId);
    if (!/^\d+$/.test(runId)) return res.status(400).json({ error: 'Invalid run ID.' });
    await githubJson(repoPath(`/actions/runs/${runId}/cancel`), { method: 'POST' });
    return res.status(202).json({ ok: true, runId, message: 'Cancellation requested from GitHub Actions.' });
  } catch (error) {
    if (error.status === 409) return res.status(409).json({ error: 'GitHub reports that this run is already finishing or cannot be cancelled.' });
    res.status(error.status || 500).json({ error: error.message || 'Could not cancel the GitHub Actions run.' });
  }
});


function filterGradleBuildOutput(raw) {
  const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inFailure = false;
  let failureTail = 0;
  let previousTaskLine = '';
  const keep = /(?:Starting a Gradle Daemon|Calculating task graph|> Task :|BUILD SUCCESSFUL|BUILD FAILED|FAILURE:|What went wrong:|Try:|Exception is:|Execution failed for task|Could not resolve|Could not find|Could not GET|Could not download|Compilation error|Unresolved reference|e: file:|w: file:|error:|warning:|actionable tasks:|Deprecated Gradle features|Run with --info|Run with --scan|A problem occurred|\* What went wrong|\* Try:)/i;
  for (let line of lines) {
    // GitHub Actions log lines often have a runner timestamp prefix.
    line = line.replace(/^\d{4}-\d{2}-\d{2}T[^ ]+\s+/, '');
    line = line.replace(/^\s*\d+>\s?/, '');
    if (/^##\[(?:group|endgroup|command|debug|notice|warning)\]/i.test(line) || /^Run \.\/gradlew\b/.test(line) || /^shell: /.test(line) || /^env:/.test(line)) continue;
    if (!line.trim()) continue;
    if (/^> Task :/.test(line)) { if (line === previousTaskLine) continue; previousTaskLine = line; } else if (!/^BUILD (?:SUCCESSFUL|FAILED)/i.test(line)) previousTaskLine = '';
    if (/^FAILURE:|^\* What went wrong:|^What went wrong:|^Execution failed for task/i.test(line)) {
      inFailure = true;
      failureTail = 0;
      out.push(line);
      continue;
    }
    if (keep.test(line)) {
      out.push(line);
      if (/^BUILD (?:SUCCESSFUL|FAILED)/i.test(line)) inFailure = false;
      continue;
    }
    if (inFailure && line.trim()) {
      out.push(line);
      failureTail++;
      if (failureTail >= 35) inFailure = false;
    }
  }
  // Keep the actual Gradle result when GitHub's step log has no task lines yet.
  return out.join('\n').trim();
}

// Returns plain-text logs from the single GitHub Actions job named "build".
// It intentionally avoids workflow-wide archives so unrelated jobs cannot leak
// into the IDE terminal. GitHub may not expose the job log until a runner starts;
// the browser retries this endpoint every five seconds while the run is active.
app.get('/api/build/:runId/logs', requireGitHubConfig, async (req, res) => {
  try {
    const runId = String(req.params.runId);
    const jobId = String(req.query.jobId || '');
    if (!/^\d+$/.test(runId) || !/^\d+$/.test(jobId)) return res.status(400).json({ error: 'A numeric run ID and build-job ID are required.' });

    // Confirm this is the "build" job for the requested run; never expose a
    // different job's log output in the IDE terminal.
    const job = await githubJson(repoPath(`/actions/jobs/${jobId}`));
    if (String(job.run_id) !== runId || String(job.name || '').toLowerCase() !== 'build') {
      return res.status(403).json({ error: 'Requested job is not the build job belonging to this workflow run.' });
    }
    try {
      // GitHub's job-log endpoint redirects to a ZIP archive, not a plain-text
      // response. Extract only the Gradle build step file and filter out Actions
      // runner setup noise so the IDE terminal resembles Android Studio's Build output.
      const response = await gh(repoPath(`/actions/jobs/${jobId}/logs`));
      let raw = '';
      if (typeof response === 'string') {
        raw = response;
      } else if (response && typeof response.arrayBuffer === 'function') {
        const bytes = Buffer.from(await response.arrayBuffer());
        try {
          const archive = new AdmZip(bytes);
          const entries = archive.getEntries().filter(entry => !entry.isDirectory && /\.txt$/i.test(entry.entryName));
          // GitHub names step-log files with numeric prefixes and often replaces
          // spaces with underscores. Normalize those names before selecting the
          // actual Gradle build step; do not accidentally choose Setup Gradle Tooling.
          const normalizedName = entry => entry.entryName.replace(/[_-]+/g, ' ').replace(/\.txt$/i, '').toLowerCase();
          const buildEntry = entries.find(entry => /build.*android.*apk.*with.*gradle/.test(normalizedName(entry)))
            || entries.find(entry => /assembledebug/.test(normalizedName(entry)));
          if (buildEntry) {
            raw = buildEntry.getData().toString('utf8');
          } else {
            // Never concatenate every step log: that interleaves setup output and
            // duplicate task lists. Select the single file with the strongest
            // Gradle-task/result signature as a safe fallback.
            const candidates = entries.map(entry => {
              const text = entry.getData().toString('utf8');
              const name = normalizedName(entry);
              const taskCount = (text.match(/^\s*> Task :/gm) || []).length;
              const hasResult = /BUILD (?:SUCCESSFUL|FAILED)/i.test(text);
              const hasFailure = /FAILURE:|What went wrong:|Android resource linking failed|Execution failed for task/i.test(text);
              const excludedSetup = /checkout|setup jdk|setup gradle tooling|gradle wrapper|extract project workspace|upload apk artifact/.test(name);
              return { text, score: taskCount * 10 + (hasResult ? 100 : 0) + (hasFailure ? 50 : 0) - (excludedSetup ? 1000 : 0) };
            }).sort((a, b) => b.score - a.score);
            raw = candidates[0]?.score > 0 ? candidates[0].text : '';
          }
        } catch (_) {
          raw = bytes.toString('utf8');
        }
      }
      const filtered = filterGradleBuildOutput(raw);
      return res.json({ available: Boolean(filtered), complete: job.status === 'completed', jobName: job.name, status: job.status, text: filtered });
    } catch (logError) {
      // No downloadable log yet can be normal while the hosted runner is starting.
      if ([404, 409, 410].includes(logError.status)) {
        return res.json({ available: false, complete: job.status === 'completed', jobName: job.name, status: job.status, text: '' });
      }
      throw logError;
    }
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message || 'Could not retrieve GitHub build-job logs.' });
  }
});

app.get('/api/build/:runId/artifacts/:artifactId/metadata', requireGitHubConfig, async (req, res) => {
  try {
    const runId = String(req.params.runId), artifactId = String(req.params.artifactId);
    if (!/^\d+$/.test(runId) || !/^\d+$/.test(artifactId)) return res.status(400).json({ error: 'Invalid artifact identifier.' });
    const meta = await githubJson(repoPath(`/actions/artifacts/${artifactId}`));
    if (meta.workflow_run?.id && String(meta.workflow_run.id) !== runId) return res.status(403).json({ error: 'Artifact does not belong to this build run.' });
    const response = await gh(repoPath(`/actions/artifacts/${artifactId}/zip`));
    const archive = Buffer.from(await response.arrayBuffer());
    const zip = new AdmZip(archive);
    const apk = zip.getEntries().find(entry => !entry.isDirectory && entry.entryName.toLowerCase().endsWith('.apk'));
    if (!apk) return res.json({ hasApk: false, artifactName: meta.name || 'android-artifact', artifactZipSizeBytes: meta.size_in_bytes || archive.length });
    const apkBytes = apk.getData();
    return res.json({
      hasApk: true,
      artifactName: meta.name || 'android-artifact',
      apkFilename: path.basename(apk.entryName).replace(/[^a-zA-Z0-9._-]/g, '_'),
      apkSizeBytes: apkBytes.length,
      artifactZipSizeBytes: meta.size_in_bytes || archive.length
    });
  } catch (error) { res.status(error.status || 500).json({ error: error.message || 'Could not read artifact metadata.' }); }
});

app.get('/api/build/:runId/artifacts/:artifactId', requireGitHubConfig, async (req, res) => {
  try {
    const runId = String(req.params.runId), artifactId = String(req.params.artifactId);
    if (!/^\d+$/.test(runId) || !/^\d+$/.test(artifactId)) return res.status(400).json({ error: 'Invalid artifact identifier.' });
    const meta = await githubJson(repoPath(`/actions/artifacts/${artifactId}`));
    if (meta.workflow_run?.id && String(meta.workflow_run.id) !== runId) return res.status(403).json({ error: 'Artifact does not belong to this build run.' });
    const response = await gh(repoPath(`/actions/artifacts/${artifactId}/zip`));
    const archive = Buffer.from(await response.arrayBuffer());
    const zip = new AdmZip(archive);
    const apk = zip.getEntries().find(e => !e.isDirectory && e.entryName.toLowerCase().endsWith('.apk'));
    if (apk) {
      const filename = path.basename(apk.entryName).replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(apk.getData());
    }
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${meta.name || 'android-artifact'}.zip"`);
    res.send(archive);
  } catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});

app.use(express.static(ROOT, { dotfiles: 'deny', index: 'index.html', maxAge: 0 }));
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) return res.status(413).json({ error: `Project ZIP upload failed: ${err.message}` });
  console.error(err); res.status(500).json({ error: 'Unexpected build bridge error.' });
});
app.listen(PORT, '127.0.0.1', () => console.log(`AndroidStudioWebUI + build bridge listening on http://localhost:${PORT}; auto-switch enabled for ${serverProfiles.filter(profileConfigured).map(profile => `${profile.name} (${profile.repoSlug})`).join(', ') || 'no configured GitHub servers'}`));
