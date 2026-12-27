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
const profiles = [1, 2].map(number => {
  const repoSlug = (process.env[`GITHUB_REPO_${number}`] || (number === 1 ? 'MAYURESH-300/Android-Studio-web-version-' : '')).trim();
  const parts = repoSlug.split('/');
  const token = (process.env[`GITHUB_TOKEN_${number}`] || '').trim();
  return {
    id: `server${number}`,
    name: (process.env[`GITHUB_SERVER_${number}_NAME`] || `Server ${number}`).trim(),
    repoSlug,
    owner: parts.length === 2 ? parts[0] : '',
    repo: parts.length === 2 ? parts[1] : '',
    token,
    baseBranch: process.env[`GITHUB_BASE_BRANCH_${number}`] || process.env.GITHUB_BASE_BRANCH || 'main',
    workflow: process.env[`GITHUB_WORKFLOW_${number}`] || process.env.GITHUB_WORKFLOW || 'build_apk.yml',
    configured: Boolean(parts.length === 2 && parts[0] && parts[1] && token && token !== 'PASTE_YOUR_NEW_GITHUB_TOKEN_HERE')
  };
});
const requestConfig = new AsyncLocalStorage();
let autoServerCursor = 0;
function currentConfig() { return requestConfig.getStore() || profiles[0]; }
function publicProfile(profile) { return { id: profile.id, name: profile.name, repository: profile.repoSlug, configured: profile.configured }; }
const REPO_SLUG = profiles[0].repoSlug;
const PORT = Number(process.env.PORT || 8787);
const MAX_UPLOAD_MB = Math.min(100, Math.max(1, Number(process.env.MAX_UPLOAD_MB || 50)));
const PRO_API_BASE = (process.env.APK_CREATOR_PRO_API_URL || 'https://online-premium-website-for-app.onrender.com').trim().replace(/\/$/, '');
const configuredBuildBridgeSecret = (process.env.BUILD_BRIDGE_SHARED_SECRET || '').trim();
const BUILD_BRIDGE_SHARED_SECRET = configuredBuildBridgeSecret.length >= 32 && !/^CHANGE_THIS/i.test(configuredBuildBridgeSecret) ? configuredBuildBridgeSecret : '';
const API = 'https://api.github.com';
const builds = new Map();
const buildRequests = new Map();
const buildStarts = new Map();
const uploads = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 1 } });
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
const allowedOrigins = (process.env.WEB_ORIGIN || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:8787,http://127.0.0.1:8787')).split(',').map(value => value.trim().replace(/\/$/, '')).filter(Boolean);
function isSameOriginRequest(req, origin) {
  if (!origin) return false;
  try {
    const parsedOrigin = new URL(origin);
    // Vercel and other reverse proxies may supply the public host/protocol in
    // forwarded headers. Fall back to the direct Host header for local hosting.
    const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
    const requestHost = forwardedHost || String(req.headers.host || '').trim();
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const requestProto = forwardedProto || (req.socket.encrypted ? 'https' : 'http');
    return Boolean(requestHost && parsedOrigin.host.toLowerCase() === requestHost.toLowerCase()
      && parsedOrigin.protocol.replace(':', '').toLowerCase() === requestProto.toLowerCase());
  } catch (_) {
    return false;
  }
}
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const normalizedOrigin = origin ? String(origin).replace(/\/$/, '') : '';
  const sameOrigin = isSameOriginRequest(req, origin);
  const explicitlyAllowed = normalizedOrigin && allowedOrigins.includes(normalizedOrigin);
  // Same-origin frontend -> /api requests do not need WEB_ORIGIN configured.
  // Cross-origin requests still require an exact WEB_ORIGIN allow-list entry.
  if (origin && !sameOrigin && !explicitlyAllowed) return res.status(403).json({ error: 'Origin is not allowed. For cross-origin hosting, set WEB_ORIGIN to the exact frontend origin.' });
  if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Build-Access, X-Build-Server, X-Build-Request-Id');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// Route-specific authorization runs before any privileged build operation. The GitHub token never reaches the browser.
app.use('/api', (req, res, next) => {
  if (req.path === '/health' || req.path === '/servers') return next();
  // User-scoped build operations are protected by Firebase ID-token validation plus
  // the APK Creator Pro Admin-authenticated reservation/ownership APIs below. A shared
  // website password would defeat per-user subscriptions by requiring every subscriber
  // to know an administrator secret. Keep it only as a legacy gate for other API paths.
  const isUserScopedBuildRoute = req.path === '/account/status'
    || req.path === '/build'
    || /^\/build\/requests\/[A-Za-z0-9_-]{20,128}(?:\/cancel)?$/.test(req.path)
    || /^\/build\/\d+(?:\/(?:cancel|logs|artifacts\/\d+(?:\/metadata)?))?$/.test(req.path);
  if (isUserScopedBuildRoute) {
    if (!bearerToken(req)) return res.status(401).json({ error: 'Sign in with your Google/Firebase account before starting or managing a build.' });
    return next();
  }
  const required = (process.env.BUILD_ACCESS_PASSWORD || '').trim();
  if (!required) {
    if (process.env.NODE_ENV === 'production') return res.status(503).json({ error: 'Backend is not secured: configure the appropriate server-side authentication for this API endpoint.' });
    return next();
  }
  const supplied = req.get('X-Build-Access') || '';
  const a = Buffer.from(supplied);
  const b = Buffer.from(required);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Build access password required or incorrect.' });
  next();
});

function requireGitHubConfig(_req, res, next) {
  const profile = currentConfig();
  if (!profile.configured) {
    return res.status(503).json({ error: `${profile.name} is not configured. Set GITHUB_REPO_${profile.id === 'server2' ? '2' : '1'} and GITHUB_TOKEN_${profile.id === 'server2' ? '2' : '1'} in the project-root .env, then restart the server.` });
  }
  next();
}
function ghHeaders(extra = {}) {
  return { Authorization: `Bearer ${currentConfig().token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...extra };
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
function repoPath(p) { const c = currentConfig(); return `/repos/${c.owner}/${c.repo}${p}`; }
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
  const ref = await githubJson(repoPath(`/git/ref/heads/${encodeURIComponent(currentConfig().baseBranch)}`));
  const branch = `web-build-${runKey}`;
  await githubJson(repoPath('/git/refs'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: ref.object.sha }) });
  const zipPath = 'workspace/project.zip';
  // GitHub's Contents API requires the current blob SHA when replacing an
  // existing file. The base branch may already contain workspace/project.zip,
  // so look up the file on the new build branch before writing it.
  let existingSha = null;
  try {
    const existingFile = await githubJson(repoPath(`/contents/${zipPath}?ref=${encodeURIComponent(branch)}`));
    if (existingFile && typeof existingFile.sha === 'string') existingSha = existingFile.sha;
  } catch (error) {
    // A 404 means this path does not exist yet and GitHub accepts a create
    // request without sha. Other errors (permissions, rate limit, etc.) must
    // not be hidden.
    if (error.status !== 404) throw error;
  }
  const fileUpdate = {
    message: `Upload web build input ${runKey}`,
    content: zipBuffer.toString('base64'),
    branch
  };
  if (existingSha) fileUpdate.sha = existingSha;
  await githubJson(repoPath(`/contents/${zipPath}`), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fileUpdate)
  });
  return { branch, zipPath };
}
async function ensureWorkflowAvailable() {
  try {
    const workflow = await githubJson(repoPath(`/actions/workflows/${encodeURIComponent(currentConfig().workflow)}`));
    if (workflow.state && workflow.state !== 'active') {
      throw new Error(`GitHub Actions workflow '${currentConfig().workflow}' is ${workflow.state}. Enable it in the target repository.`);
    }
    return workflow;
  } catch (error) {
    if (error.status === 404) {
      const diagnostic = new Error(`GitHub returned HTTP 404 for workflow '${currentConfig().workflow}'. Commit .github/workflows/${currentConfig().workflow} to the DEFAULT BRANCH of ${currentConfig().owner}/${currentConfig().repo} first. Also verify the server token can access this repository and has Actions: read/write and Contents: read/write permissions. The workflow must exist on the default branch before workflow_dispatch can be called.`);
      diagnostic.status = 404;
      throw diagnostic;
    }
    throw error;
  }
}
async function dispatchWorkflow(branch) {
  // The workflow supplied by the user declares no workflow_dispatch inputs.
  // Dispatch only the ref so the unchanged YAML can checkout workspace/project.zip.
  await githubJson(repoPath(`/actions/workflows/${encodeURIComponent(currentConfig().workflow)}/dispatches`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: branch })
  });
}
async function findRun(branch) {
  const data = await githubJson(repoPath(`/actions/workflows/${encodeURIComponent(currentConfig().workflow)}/runs?branch=${encodeURIComponent(branch)}&event=workflow_dispatch&per_page=10`));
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
  const [run, jobs, artifacts] = await Promise.all([
    githubJson(repoPath(`/actions/runs/${runId}`)),
    githubJson(repoPath(`/actions/runs/${runId}/jobs?per_page=100`)),
    githubJson(repoPath(`/actions/runs/${runId}/artifacts?per_page=100`))
  ]);
  return {
    id: run.id, runNumber: run.run_number, status: run.status, conclusion: run.conclusion,
    title: run.display_title || run.name, branch: run.head_branch, createdAt: run.created_at,
    updatedAt: run.updated_at, htmlUrl: run.html_url,
    jobs: (jobs.jobs || []).map(job => ({ name: job.name, status: job.status, conclusion: job.conclusion, steps: (job.steps || []).map(s => ({ name: s.name, number: s.number, status: s.status, conclusion: s.conclusion })) })),
    artifacts: (artifacts.artifacts || []).filter(a => !a.expired).map(a => ({ id: a.id, name: a.name, size: a.size_in_bytes, expired: a.expired }))
  };
}

function bearerToken(req) {
  const match = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ''));
  return match ? match[1].trim() : '';
}
function safeRequestId(value) {
  const id = String(value || '');
  return /^[A-Za-z0-9_-]{20,128}$/.test(id) ? id : '';
}
async function callProBuildApi(pathname, token, body) {
  if (!PRO_API_BASE || !BUILD_BRIDGE_SHARED_SECRET) {
    const error = new Error('Build entitlement bridge is not configured. Set APK_CREATOR_PRO_API_URL and the same BUILD_BRIDGE_SHARED_SECRET on both backend services.');
    error.status = 503; throw error;
  }
  const response = await fetch(`${PRO_API_BASE}${pathname}`, {
    method: 'POST', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Build-Bridge-Key': BUILD_BRIDGE_SHARED_SECRET },
    body: JSON.stringify(body || {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || data.error || `APK Creator Pro returned HTTP ${response.status}.`);
    error.status = response.status; error.code = data.code || null; error.payload = data; throw error;
  }
  return data;
}
function requireFirebaseToken(req, res, next) {
  if (!bearerToken(req)) return res.status(401).json({ error: 'Sign in with your Google/Firebase account before starting or managing a build.' });
  next();
}
async function resolveBuildRecord(req, requestId, runId = '') {
  const token = bearerToken(req);
  if (!token) { const error = new Error('Sign in with your Google/Firebase account first.'); error.status = 401; throw error; }
  const answer = await callProBuildApi('/api/builds/resolve', token, { requestId, ...(runId ? { runId: String(runId) } : {}) });
  const record = answer.request;
  if (!record) { const error = new Error('Build request was not found for this signed-in account.'); error.status = 404; throw error; }
  return record;
}
function useRecordProfile(record, next) {
  const profile = profiles.find(item => item.id === record?.serverId);
  if (profile && profile.id !== currentConfig().id) return requestConfig.run(profile, next);
  next();
}
async function requireOwnedBuild(req, res, next) {
  const requestId = safeRequestId(req.get('X-Build-Request-Id'));
  if (!requestId) return res.status(400).json({ error: 'Missing or invalid X-Build-Request-Id. Reload the build session and try again.' });
  try {
    const record = await resolveBuildRecord(req, requestId, req.params.runId || '');
    if (!record.runId || (req.params.runId && String(record.runId) !== String(req.params.runId))) return res.status(403).json({ error: 'This workflow run does not belong to this build request.' });
    req.accountBuildRecord = record;
    req.buildRequestId = requestId;
    useRecordProfile(record, next);
  } catch (error) { res.status(error.status || 502).json({ error: error.message || 'Could not verify build ownership.' }); }
}
async function resolveServerConfigForRecord(record, callback) {
  const profile = profiles.find(item => item.id === record?.serverId);
  if (!profile) { const error = new Error('The build record does not identify a configured GitHub server.'); error.status = 503; throw error; }
  return requestConfig.run(profile, callback);
}
async function cancelRemoteRun(record) {
  const profile = profiles.find(item => item.id === record?.serverId);
  if (!profile || !profile.configured) { const error = new Error('The GitHub server for this build is no longer configured.'); error.status = 503; throw error; }
  return requestConfig.run(profile, async () => {
    const existing = await githubJson(repoPath(`/actions/runs/${encodeURIComponent(String(record.runId))}`));
    if (existing.status === 'completed') return { alreadyFinished: true, conclusion: existing.conclusion || null };
    try {
      await githubJson(repoPath(`/actions/runs/${encodeURIComponent(String(record.runId))}/cancel`), { method: 'POST' });
      return { accepted: true, alreadyFinished: false };
    } catch (error) {
      if (error.status === 409) {
        const latest = await githubJson(repoPath(`/actions/runs/${encodeURIComponent(String(record.runId))}`));
        if (latest.status === 'completed') return { alreadyFinished: true, conclusion: latest.conclusion || null };
      }
      throw error;
    }
  });
}
async function requestCancellation(req, requestId) {
  const token = bearerToken(req);
  const data = await callProBuildApi('/api/builds/cancel-request', token, { requestId });
  return data.request;
}
function getRunLogText(archiveBuffer) {
  const zip = new AdmZip(archiveBuffer);
  const lines = [];
  for (const entry of zip.getEntries().filter(e => !e.isDirectory && /\.txt$/i.test(e.entryName)).sort((a, b) => a.entryName.localeCompare(b.entryName))) {
    lines.push(`\n===== ${entry.entryName} =====`);
    lines.push(entry.getData().toString('utf8'));
  }
  return lines.join('\n').trim();
}

// Select a GitHub server per request. A build's selected server is returned to the
// browser and sent on every later status, artifact, and cancellation request.
app.use('/api', (req, _res, next) => {
  let profile;
  const runMatch = req.path.match(/^\/build\/(\d+)(?:\/|$)/);
  const runState = runMatch ? builds.get(String(runMatch[1])) : null;
  if (runState?.profileId) profile = profiles.find(item => item.id === runState.profileId);
  if (!profile) {
    const requested = String(req.get('X-Build-Server') || 'auto').toLowerCase();
    if (requested === 'server1' || requested === 'server2') profile = profiles.find(item => item.id === requested);
    else if (req.method === 'POST' && req.path === '/build') {
      const ready = profiles.filter(item => item.configured);
      if (ready.length) { profile = ready[autoServerCursor % ready.length]; autoServerCursor += 1; }
    }
  }
  requestConfig.run(profile || profiles[0], next);
});

// Same-origin account-status proxy. The browser sends its Firebase ID token to
// this APK Creator backend; this server forwards it to Online Premium server-to-server
// so the browser is not blocked by the Premium service's CORS policy.
app.get('/api/account/status', requireFirebaseToken, async (req, res) => {
  const token = bearerToken(req);
  if (!PRO_API_BASE) return res.status(503).json({ success: false, message: 'APK Creator Pro API URL is not configured on the APK Creator backend.' });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${PRO_API_BASE}/api/builds/status`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal
    });
    const payload = await response.json().catch(() => ({}));
    res.setHeader('Cache-Control', 'no-store');
    if (!response.ok) {
      return res.status(response.status).json({
        success: false,
        message: payload.message || payload.error || `Online Premium account API returned HTTP ${response.status}.`
      });
    }
    return res.status(200).json(payload);
  } catch (error) {
    const timeoutError = error && error.name === 'AbortError';
    return res.status(timeoutError ? 504 : 502).json({
      success: false,
      message: timeoutError
        ? 'Online Premium account API timed out. Check whether its Render service is awake.'
        : `APK Creator could not reach Online Premium account API: ${error && error.message ? error.message : 'network error'}.`
    });
  } finally {
    clearTimeout(timeout);
  }
});

app.get('/api/health', (_req, res) => res.json({
  ok: true,
  githubConfigured: profiles.some(profile => profile.configured),
  entitlementConfigured: Boolean(PRO_API_BASE && BUILD_BRIDGE_SHARED_SECRET),
  repository: profiles[0].repoSlug,
  servers: profiles.map(publicProfile)
}));
app.get('/api/servers', (_req, res) => res.json({ servers: profiles.map(publicProfile) }));

app.post('/api/build', requireFirebaseToken, requireGitHubConfig, uploads.single('projectZip'), async (req, res) => {
  let branch = null, requestId = '', accountToken = bearerToken(req), reservationMade = false, remoteDispatchStarted = false;
  let requestState = null;
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const startWindow = buildStarts.get(clientIp) || { count: 0, start: Date.now() };
  if (Date.now() - startWindow.start > 60 * 60 * 1000) { startWindow.count = 0; startWindow.start = Date.now(); }
  if (startWindow.count >= 20) return res.status(429).json({ error: 'Build limit reached for this IP (20 builds/hour). Try again later.' });
  startWindow.count += 1; buildStarts.set(clientIp, startWindow);
  try {
    requestId = safeRequestId(req.get('X-Build-Request-Id'));
    if (!requestId) return res.status(400).json({ error: 'Missing X-Build-Request-Id. Start the build again to create a unique request ID.' });
    if (!req.file) return res.status(400).json({ error: 'Upload the current project ZIP as projectZip.' });
    const variant = 'debug';
    const normalizedZip = normalizeProjectZip(req.file.buffer);
    await ensureWorkflowAvailable();

    let reserved;
    try {
      reserved = await callProBuildApi('/api/builds/reserve', accountToken, { requestId });
      reservationMade = true;
    } catch (error) {
      // A request ID is idempotent. If a prior response was lost, return that same run
      // instead of charging a second time or dispatching a duplicate workflow.
      if (error.status === 409 && error.code === 'DUPLICATE_BUILD_REQUEST') {
        const existing = await resolveBuildRecord(req, requestId);
        if (existing.status === 'committed' && existing.runId) {
          return res.status(202).json({ runId: existing.runId, runUrl: existing.runUrl, branch: existing.branch, variant, serverId: existing.serverId, requestId, message: 'Returning the existing workflow for this idempotent build request.' });
        }
        return res.status(409).json({ error: existing.status === 'cancelled' || existing.cancelRequested ? 'This build request was canceled or is being canceled.' : 'This build request has already been reserved or is still being processed. Wait for its status rather than submitting it again.', code: 'DUPLICATE_BUILD_REQUEST', requestId });
      }
      throw error;
    }
    requestState = { requestId, profileId: currentConfig().id, branch: null, runId: null, dispatchStarted: false, cancelRequested: false, createdAt: Date.now() };
    buildRequests.set(requestId, requestState);
    const initial = await resolveBuildRecord(req, requestId);
    if (initial.cancelRequested || initial.status === 'cancelled') {
      await callProBuildApi('/api/builds/release', accountToken, { requestId, reason: 'Canceled before GitHub upload' }).catch(() => {});
      buildRequests.delete(requestId);
      return res.status(409).json({ error: 'Build canceled before upload started.', cancelled: true });
    }

    const runKey = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const created = await createBuildBranch(runKey, normalizedZip.buffer);
    branch = created.branch;
    requestState.branch = branch;
    const afterUpload = await resolveBuildRecord(req, requestId);
    if (afterUpload.cancelRequested || requestState.cancelRequested) {
      await deleteBuildBranch(branch);
      await callProBuildApi('/api/builds/release', accountToken, { requestId, reason: 'Canceled before workflow dispatch' });
      buildRequests.delete(requestId);
      return res.status(409).json({ error: 'Build canceled before GitHub Actions started.', cancelled: true });
    }

    requestState.dispatchStarted = true;
    remoteDispatchStarted = true;
    try {
      await dispatchWorkflow(created.branch);
    } catch (error) {
      // A clear HTTP 4xx means GitHub rejected the dispatch. Network/5xx results are
      // ambiguous, so do not refund an entitlement when GitHub may have accepted it.
      if (error.status >= 400 && error.status < 500) {
        remoteDispatchStarted = false;
        await callProBuildApi('/api/builds/release', accountToken, { requestId, reason: `GitHub rejected workflow dispatch HTTP ${error.status}` }).catch(() => {});
      }
      throw error;
    }
    const run = await getRunEventually(created.branch);
    requestState.runId = String(run.id);
    const committed = await callProBuildApi('/api/builds/commit', accountToken, {
      requestId, runId: String(run.id), runUrl: String(run.html_url || ''), branch,
      serverId: currentConfig().id, repoSlug: currentConfig().repoSlug
    });
    builds.set(String(run.id), { branch, requestId, createdAt: Date.now(), cleaned: false, profileId: currentConfig().id });
    if (requestState.cancelRequested || committed.request?.cancelRequested) {
      try { await cancelRemoteRun({ runId: String(run.id), serverId: currentConfig().id }); }
      catch (error) { console.warn('Build cancellation raced with workflow start:', error.message || error); }
    }
    res.status(202).json({ runId: run.id, runUrl: run.html_url, branch, variant, serverId: currentConfig().id, requestId, entitlement: committed.account, message: `Project ZIP uploaded and GitHub Actions started${normalizedZip.flattened ? ' (single wrapper folder flattened)' : ''}. The current workflow builds Debug only.` });
  } catch (error) {
    if (branch) await deleteBuildBranch(branch);
    // Refund only when this backend knows the remote dispatch did not happen.
    if (requestId && reservationMade && !remoteDispatchStarted) {
      await callProBuildApi('/api/builds/release', accountToken, { requestId, reason: error.message || 'Build failed before GitHub dispatch' }).catch(releaseError => console.error('Pre-dispatch entitlement release failed:', releaseError.message || releaseError));
    }
    if (requestId) buildRequests.delete(requestId);
    console.error('Build start failed:', error);
    res.status(error.status || 500).json({ error: error.message || 'Could not start GitHub Actions build.', code: error.code || undefined });
  }
});

app.get('/api/build/requests/:requestId', requireFirebaseToken, async (req, res) => {
  const requestId = safeRequestId(req.params.requestId);
  if (!requestId) return res.status(400).json({ error: 'Invalid build request ID.' });
  try {
    const record = await resolveBuildRecord(req, requestId);
    const state = record.status === 'committed' && record.runId ? 'started'
      : record.status === 'cancelled' || record.status === 'released' && record.cancelRequested ? 'cancelled'
      : record.status === 'released' ? 'released' : 'starting';
    res.set('Cache-Control', 'no-store');
    res.json({ requestId, state, runId: record.runId || null, runUrl: record.runUrl || null, branch: record.branch || null, serverId: record.serverId || null, cancelRequested: Boolean(record.cancelRequested), status: record.status });
  } catch (error) { res.status(error.status || 502).json({ error: error.message || 'Could not read build request status.' }); }
});

app.post('/api/build/requests/:requestId/cancel', requireFirebaseToken, async (req, res) => {
  const requestId = safeRequestId(req.params.requestId);
  const headerRequestId = safeRequestId(req.get('X-Build-Request-Id'));
  if (!requestId || requestId !== headerRequestId) return res.status(400).json({ error: 'Build request ID does not match X-Build-Request-Id.' });
  try {
    const record = await requestCancellation(req, requestId);
    const local = buildRequests.get(requestId);
    if (local) local.cancelRequested = true;
    if (record.status === 'committed' && record.runId) {
      const result = await cancelRemoteRun(record);
      return res.status(202).json({ success: true, state: result.alreadyFinished ? 'already-finished' : 'cancellation-requested', runId: record.runId, serverId: record.serverId || null, ...result });
    }
    // If the build hasn't reached dispatch, the start handler sees cancelRequested and
    // releases the reservation. Never claim that a remote run stopped before GitHub confirms.
    return res.status(202).json({ success: true, state: record.status === 'cancelled' ? 'cancelled-before-start' : 'cancellation-requested', runId: record.runId || null, message: 'Cancellation intent recorded. The build starter will stop before dispatch if possible.' });
  } catch (error) { res.status(error.status || 502).json({ error: error.message || 'Could not request build cancellation.' }); }
});

app.get('/api/build/:runId', requireFirebaseToken, requireOwnedBuild, requireGitHubConfig, async (req, res) => {
  try {
    if (!/^\d+$/.test(req.params.runId)) return res.status(400).json({ error: 'Invalid run ID.' });
    const details = await runDetails(req.params.runId);
    const state = builds.get(String(details.id));
    if (details.status === 'completed' && !state?.cleaned && req.accountBuildRecord.branch) {
      if (state) state.cleaned = true;
      setTimeout(() => { void deleteBuildBranch(req.accountBuildRecord.branch); }, 1500).unref?.();
    }
    res.json(details);
  } catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});
app.post('/api/build/:runId/cancel', requireFirebaseToken, requireOwnedBuild, requireGitHubConfig, async (req, res) => {
  try {
    const record = await requestCancellation(req, req.buildRequestId);
    const result = await cancelRemoteRun({ ...record, runId: String(req.params.runId), serverId: record.serverId || currentConfig().id });
    res.status(202).json({ success: true, state: result.alreadyFinished ? 'already-finished' : 'cancellation-requested', runId: String(req.params.runId), serverId: req.accountBuildRecord.serverId || currentConfig().id, ...result });
  } catch (error) { res.status(error.status || 502).json({ error: error.message || 'Could not cancel the GitHub Actions run.' }); }
});
app.get('/api/build/:runId/logs', requireFirebaseToken, requireOwnedBuild, requireGitHubConfig, async (req, res) => {
  try {
    const run = await githubJson(repoPath(`/actions/runs/${req.params.runId}`));
    let text = '', available = false;
    try {
      const response = await gh(repoPath(`/actions/runs/${req.params.runId}/logs`));
      text = getRunLogText(Buffer.from(await response.arrayBuffer()));
      available = Boolean(text);
    } catch (error) {
      if (![404, 409, 410].includes(error.status)) throw error;
    }
    res.json({ available, text, complete: run.status === 'completed', lines: text ? text.split('\n') : [], status: run.status });
  } catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});
app.get('/api/build/:runId/artifacts/:artifactId/metadata', requireFirebaseToken, requireOwnedBuild, requireGitHubConfig, async (req, res) => {
  try {
    const runId = String(req.params.runId), artifactId = String(req.params.artifactId);
    if (!/^\d+$/.test(runId) || !/^\d+$/.test(artifactId)) return res.status(400).json({ error: 'Invalid artifact identifier.' });
    const meta = await githubJson(repoPath(`/actions/artifacts/${artifactId}`));
    if (meta.workflow_run?.id && String(meta.workflow_run.id) !== runId) return res.status(403).json({ error: 'Artifact does not belong to this build run.' });
    const response = await gh(repoPath(`/actions/artifacts/${artifactId}/zip`));
    const archive = Buffer.from(await response.arrayBuffer());
    const zip = new AdmZip(archive);
    const apk = zip.getEntries().find(entry => !entry.isDirectory && entry.entryName.toLowerCase().endsWith('.apk'));
    res.set('Cache-Control', 'no-store');
    res.json({ hasApk: Boolean(apk), apkFilename: apk ? path.basename(apk.entryName) : null, apkSizeBytes: apk ? apk.getData().length : 0, artifactZipSizeBytes: archive.length });
  } catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});
app.get('/api/build/:runId/artifacts/:artifactId', requireFirebaseToken, requireOwnedBuild, requireGitHubConfig, async (req, res) => {
  try {
    const runId = String(req.params.runId), artifactId = String(req.params.artifactId);
    if (!/^\d+$/.test(runId) || !/^\d+$/.test(artifactId)) return res.status(400).json({ error: 'Invalid artifact identifier.' });
    const meta = await githubJson(repoPath(`/actions/artifacts/${artifactId}`));
    if (meta.workflow_run?.id && String(meta.workflow_run.id) !== runId) return res.status(403).json({ error: 'Artifact does not belong to this build run.' });
    const response = await gh(repoPath(`/actions/artifacts/${artifactId}/zip`));
    const archive = Buffer.from(await response.arrayBuffer());
    const zip = new AdmZip(archive);
    const apk = zip.getEntries().find(entry => !entry.isDirectory && entry.entryName.toLowerCase().endsWith('.apk'));
    if (apk) {
      const filename = path.basename(apk.entryName).replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(apk.getData());
    }
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${String(meta.name || 'android-artifact').replace(/[^a-zA-Z0-9._-]/g, '_')}.zip"`);
    res.send(archive);
  } catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});

app.use(express.static(ROOT, { dotfiles: 'deny', index: 'index.html', maxAge: 0 }));
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) return res.status(413).json({ error: `Project ZIP upload failed: ${err.message}` });
  console.error(err); res.status(500).json({ error: 'Unexpected build bridge error.' });
});
if (require.main === module) {
  app.listen(PORT, '127.0.0.1', () => console.log(`AndroidStudioWebUI + build bridge listening on http://localhost:${PORT} for ${currentConfig().owner}/${currentConfig().repo}`));
}
module.exports = app;
