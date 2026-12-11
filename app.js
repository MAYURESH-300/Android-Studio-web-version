(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const win = $('#ideWindow');
  const tabsEl = $('#editorTabs');
  const gutter = $('#codeGutter');
  const codeView = $('#codeView');
  const toast = $('#toast');
  const bottomPanel = $('#bottomToolWindow');
  const bottomTitle = $('#bottomWindowTitle');
  const bottomSubtitle = $('#bottomWindowSubtitle');
  const bottomBody = $('#bottomWindowBody');
  const projectPaneEl = $('#projectPane');
  const projectPaneResizerEl = $('#paneResizer');
  const PROJECT_PANE_KEY = 'apkweb.project-pane-visible.v1';
  const BUILD_OWNER = 'MAYURESH-300';
  const BUILD_REPO = 'Android-Studio-web-version-';
  const BUILD_WORKFLOW = 'build_apk.yml';
  const BUILD_SERVER_KEY = 'apkweb.build-server.v1';
  let selectedBuildServer = 'auto';
  try { selectedBuildServer = localStorage.getItem(BUILD_SERVER_KEY) || 'auto'; } catch (_) {}
  if (!['auto', 'server1', 'server2'].includes(selectedBuildServer)) selectedBuildServer = 'auto';
  const ACTIONS_URL = `https://github.com/${BUILD_OWNER}/${BUILD_REPO}/actions/workflows/${BUILD_WORKFLOW}`;
  // Only contact localhost when the UI itself is being used locally. A published
  // HTTPS page must not silently probe http://localhost:8787: that can trigger the
  // browser's local-network/device permission prompt and cannot reach the publisher's
  // machine anyway. Published deployments must configure a reachable HTTPS backend.
  const configuredApiBase = document.querySelector('meta[name="build-api-base"]')?.content?.trim();
  const localPageHost = ['localhost', '127.0.0.1', '::1'].includes(String(location.hostname || '').toLowerCase());
  const API_BASE = (localPageHost ? 'http://localhost:8787' : (configuredApiBase || location.origin)).replace(/\/$/, '');
  let buildPollTimer = null;
  let lastRunId = null;
  let lastRunSnapshot = '';
  const settingsMenu = $('#settingsPopover');
  const genericMenu = $('#genericPopover');
  const searchOverlay = $('#searchOverlay');
  const searchInput = $('#searchInput');
  const searchResults = $('#searchResults');
  let toastTimer;
  let activeFile = 'AndroidManifest.xml';
  let openFiles = ['apk_creation_system_report.txt', 'privacy_policy.txt', 'ServerBuildService.kt', 'AndroidManifest.xml', 'Implementation Plan', 'Task List', 'theme.css', 'TODO'];
  let searchIndex = 0;

  let samples = {
    'AndroidManifest.xml': { lang: 'xml', path: ['app','manifests','AndroidManifest.xml'], position: '26:120', warnings: 2, checks: 9, code: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE" />

    <application
        android:allowBackup="true"
        android:dataExtractionRules="@xml/data_extraction_rules"
        android:fullBackupContent="@xml/backup_rules"
        android:icon="@drawable/baseline_code_24"
        android:label="Android App Creator"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:theme="@style/Theme.APKCreatorGithuboracle"
        android:usesCleartextTraffic="false">

        <activity
            android:name="com.example.apkgenerator.MainActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboard|keyboardHidden|uiMode"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>` },
    'ServerBuildService.kt': { lang: 'kotlin', path: ['app','kotlin+java','com.example','apkgenerator','ServerBuildService.kt'], position: '54:42', warnings: 10, checks: 4, code: `package com.example.test

import java.io.File
import java.net.InetAddress
import java.net.UnknownHostException
import java.util.concurrent.TimeUnit

/**
 * Service for managing Cloud Server-Based APK/AAB builds (Method 4 Architecture).
 * Handles project compression, upload to Oracle Cloud / Server REST endpoint,
 * live log streaming, and saving the compiled APK/AAB binary locally.
 */
data class CloudBuildRequest(
    val serverUrl: String,
    val projectDir: File,
    val buildVariant: String = "debug", // "debug" or "release"
    val outputFormat: String = "apk" // "apk" or "aab"
)

data class CloudBuildResponse(
    val isSuccess: Boolean,
    val apkFile: File? = null,
    val logs: String = "",
    val errorMessage: String? = null
)

private object FallbackDns : Dns {
    override fun lookup(hostname: String): List<InetAddress> {
        return try {
            Dns.SYSTEM.lookup(hostname)
        } catch (e: UnknownHostException) {
            if (hostname.equals("api.github.com", ignoreCase = true)) {
                emptyList()
            } else {
                throw e
            }
        }
    }
}

class ServerBuildService(
    private val client: HttpClient,
    private val buildDirectory: File
) {
    suspend fun build(request: CloudBuildRequest): CloudBuildResponse {
        require(request.projectDir.exists()) { "Project directory does not exist" }
        val archive = createProjectArchive(request.projectDir)
        return uploadAndCollectLogs(request, archive)
    }
}` },
    'MainActivity.kt': { lang: 'kotlin', path: ['app','kotlin+java','com.example','MainActivity.kt'], position: '38:16', warnings: 3, checks: 12, code: `package com.example.apkgenerator

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.example.apkgenerator.ui.theme.APKCreatorTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            APKCreatorTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    ApkCreatorHome()
                }
            }
        }
    }
}

@Composable
private fun ApkCreatorHome() {
    // Screen content is owned by the feature UI layer.
}` },
    'TestCodeEditorActivity.kt': { lang: 'kotlin', path: ['app','kotlin+java','com.example','test','TestCodeEditorActivity.kt'], position: '29:9', warnings: 1, checks: 8, code: `package com.example.test

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier

class TestCodeEditorActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            CodeEditorPreview()
        }
    }
}

@Composable
private fun CodeEditorPreview() {
    Column(modifier = Modifier.fillMaxSize()) {
        Text(text = "Code editor preview")
    }
}` },
    'apk_creation_system_report.txt': { lang: 'text', path: ['app','apk_creation_system_report.txt'], position: '1:1', warnings: 0, checks: 1, code: `APK CREATION SYSTEM REPORT
=========================

Build architecture: Cloud server-based build (Method 4)
Project: APK Creator github+oracle

Components
----------
- Project archive preparation
- Remote build request
- Build log stream
- APK/AAB artifact download
- Local output verification

Status
------
This browser UI is a visual prototype. The displayed action controls do not
connect to a real Android SDK, Gradle daemon, device or cloud build endpoint.` },
    'privacy_policy.txt': { lang: 'text', path: ['app','privacy_policy.txt'], position: '1:1', warnings: 0, checks: 1, code: `PRIVACY POLICY
==============

This file is a sample project tab used to reproduce the reference editor view.

Data handling
-------------
- Explain what information the application collects.
- Explain how data is used and stored.
- Provide contact details for privacy requests.
- Keep the published policy consistent with actual app behavior.

Replace this sample with the real policy before publication.` },
    '.env': { lang: 'env', path: ['project','.env'], position: '1:1', warnings: 0, checks: 3, code: `# Local development configuration (sample values only)
APP_NAME=APKCreator
BUILD_VARIANT=debug
BUILD_OUTPUT=apk
SERVER_URL=http://localhost:8080
# Never place production secrets in a browser-delivered .env file.` },
    'Implementation Plan': { lang: 'markdown', path: ['project','Implementation Plan'], position: '12:1', warnings: 0, checks: 2, code: `# Implementation Plan

## Interface shell
- Reproduce the dark IDE frame and high-contrast separators.
- Keep tool rails, project tree, tabs, editor and status bar independent.

## Editor
- Support Kotlin, XML, text, Markdown, CSS, JSON and Gradle file tabs.
- Use monospace typography, line numbers and language-aware colors.

## Interaction boundaries
- Tabs and file tree are interactive in this preview.
- Run, build, sync and debug need a real backend before execution.` },
    'Task List': { lang: 'markdown', path: ['project','Task List'], position: '4:1', warnings: 1, checks: 3, code: `# Task List

- [x] Recreate top app toolbar
- [x] Add left and right tool rails
- [x] Add file tree and code editor layout
- [x] Add vector logo assets
- [x] Add syntax coloring and high-contrast edges
- [ ] Connect a real project filesystem
- [ ] Connect Gradle build/run execution
- [ ] Add emulator/device streaming` },
    'theme.css': { lang: 'css', path: ['web','theme.css'], position: '19:5', warnings: 0, checks: 5, code: `:root {
  --studio-background: #191a1c;
  --studio-panel: #202124;
  --studio-border: #383a3f;
  --studio-border-strong: #4c5058;
  --studio-selection: #18477a;
  --studio-accent: #4c9aff;
}

.editor-pane {
  display: flex;
  min-width: 0;
  border-right: 1px solid var(--studio-border-strong);
}` },
    'TODO': { lang: 'text', path: ['project','TODO'], position: '1:1', warnings: 0, checks: 1, code: `TODO
====

[ ] Add real filesystem/project loading
[ ] Add Gradle task execution through a backend
[ ] Stream emulator preview or app output
[ ] Add tests for tab lifecycle and keyboard navigation
[ ] Verify layout on narrow desktop windows` },
    'build.gradle.kts (Project)': { lang: 'kotlin', path: ['Gradle Scripts','build.gradle.kts (Project)'], position: '8:1', warnings: 0, checks: 6, code: `plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.kotlin.compose) apply false
}

// Project-level plugin versions are managed through libs.versions.toml.` },
    'build.gradle.kts (Module)': { lang: 'kotlin', path: ['Gradle Scripts','build.gradle.kts (Module)'], position: '14:12', warnings: 0, checks: 8, code: `plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "com.example.apkgenerator"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.example.apkgenerator"
        minSdk = 21
        targetSdk = 34
    }
}` },
    'proguard-rules.pro': { lang: 'text', path: ['Gradle Scripts','proguard-rules.pro'], position: '1:1', warnings: 0, checks: 1, code: `# Add project-specific ProGuard rules here.
# Keep rules for reflective libraries as required by the application.
-keepattributes *Annotation*` },
    'gradle.properties': { lang: 'text', path: ['Gradle Scripts','gradle.properties'], position: '1:1', warnings: 0, checks: 1, code: `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true` },
    'gradle-wrapper.properties': { lang: 'text', path: ['Gradle Scripts','gradle-wrapper.properties'], position: '1:1', warnings: 0, checks: 1, code: `distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\://services.gradle.org/distributions/gradle-9.4.1-bin.zip
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists` },
    'libs.versions.toml': { lang: 'toml', path: ['Gradle Scripts','libs.versions.toml'], position: '1:1', warnings: 0, checks: 2, code: `[versions]
agp = "9.0.1"
kotlin = "2.1.0"

[plugins]
android-application = { id = "com.android.application", version.ref = "agp" }
kotlin-android = { id = "org.jetbrains.kotlin.android", version.ref = "kotlin" }
kotlin-compose = { id = "org.jetbrains.kotlin.plugin.compose", version.ref = "kotlin" }` },
    'local.properties': { lang: 'text', path: ['Gradle Scripts','local.properties'], position: '1:1', warnings: 0, checks: 1, code: `# Local SDK path is intentionally omitted from this shareable prototype.
# Set sdk.dir on the machine that owns the Android SDK.` },
    'settings.gradle.kts': { lang: 'kotlin', path: ['Gradle Scripts','settings.gradle.kts'], position: '1:1', warnings: 0, checks: 4, code: `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories { google(); mavenCentral() }
}

rootProject.name = "APK Creator github+oracle"
include(":app")` },
    'google-services.json': { lang: 'json', path: ['app','google-services.json'], position: '1:1', warnings: 0, checks: 1, code: `{
  "project_info": {
    "project_number": "000000000000",
    "project_id": "sample-project",
    "storage_bucket": "sample-project.appspot.com"
  },
  "client": []
}` }
  };
  let fileNames = Object.keys(samples);
  let workspaceEntries = new Map(); // path -> { bytes: Uint8Array, text: boolean }
  let workspaceRoot = 'SupportAdmin';
  const RECENT_PROJECTS_KEY = 'apkweb.recent-projects.v1';
  const RECENT_PROJECTS_LIMIT = 12;
  function projectSnapshotKey(name) { return `project:${String(name || 'Project').trim() || 'Project'}`; }
  function getRecentProjects() {
    try {
      const stored = JSON.parse(localStorage.getItem(RECENT_PROJECTS_KEY) || '[]');
      return Array.isArray(stored) ? stored.filter(name => typeof name === 'string' && name.trim()).map(name => name.trim()).filter((name, index, all) => all.findIndex(x => x.toLowerCase() === name.toLowerCase()) === index).slice(0, RECENT_PROJECTS_LIMIT) : [];
    } catch (_) { return []; }
  }
  function rememberRecentProject(name) {
    const clean = String(name || '').trim();
    if (!clean) return;
    const next = [clean, ...getRecentProjects().filter(item => item.toLowerCase() !== clean.toLowerCase())].slice(0, RECENT_PROJECTS_LIMIT);
    try { localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(next)); } catch (_) {}
  }
  let saveTimer = null;
  let historyTimer = null;
  const HISTORY_LIMIT = 12;
  const TERMINAL_LOG_KEY = 'apkweb.terminal-build-job-logs.v2';
  const LAST_BUILD_RUN_KEY = 'apkweb.last-build-run.v1';
  const LAST_BUILD_REQUEST_KEY = 'apkweb.last-build-request.v1';
  const LAST_BUILD_SERVER_KEY = 'apkweb.last-build-server.v1';
  const THEME_KEY = 'apkweb.theme.v1';
  const FONT_SIZE_KEY = 'apkweb.editor-font-size.v1';
  const dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open('AndroidStudioWebUIWorkspace', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('state');
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
  });
  async function persistWorkspace() {
    if (!workspaceEntries.size) return;
    try {
      const db = await dbPromise;
      const entries = [...workspaceEntries.entries()].map(([path, entry]) => ({path, bytes: entry.bytes, text: entry.text}));
      const state = { entries, workspaceRoot, activeFile, openFiles: [...openFiles] };
      rememberRecentProject(workspaceRoot);
      await new Promise((resolve, reject) => {
        const tx = db.transaction('state','readwrite');
        tx.objectStore('state').put(state, 'workspace');
        // Keep each project independently so Recent Projects switches back to its saved files and tabs.
        tx.objectStore('state').put(state, projectSnapshotKey(workspaceRoot));
        tx.oncomplete=resolve; tx.onerror=()=>reject(tx.error);
      });
    } catch (err) { toastMessage('Auto-save failed. Browser storage may be unavailable or full. Export a ZIP backup.'); }
  }
  function scheduleSave() { clearTimeout(saveTimer); saveTimer=setTimeout(persistWorkspace, 350); scheduleHistorySnapshot('Auto-save'); }
  async function loadSavedProjectState(key) {
    const db = await dbPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('state','readonly');
      const req = tx.objectStore('state').get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function loadPersistedWorkspace() {
    try {
      const state = await loadSavedProjectState('workspace');
      if (state?.entries?.length) {
        workspaceRoot=state.workspaceRoot||'Project';
        workspaceEntries=new Map(state.entries.map(e=>[e.path,{bytes:new Uint8Array(e.bytes),text:e.text}]));
        openFiles=[...(state.openFiles || [])]; activeFile=state.activeFile || '';
        activateWorkspace(state.openFiles, state.activeFile);
        rememberRecentProject(workspaceRoot);
        await persistWorkspace(); // migrate the active project into its own Recent Projects snapshot.
        return true;
      }
    } catch (e) { console.warn('Could not restore saved workspace',e); }
    return false;
  }
  async function switchToRecentProject(name) {
    const target = String(name || '').trim();
    if (!target) return;
    if (target.toLowerCase() === String(workspaceRoot).toLowerCase()) { toastMessage(`Already working in ${workspaceRoot}.`); return; }
    try {
      await persistWorkspace();
      let state = await loadSavedProjectState(projectSnapshotKey(target));
      // Backwards compatibility: the old single-workspace record may still belong to this project.
      if (!state?.entries?.length) {
        const oldState = await loadSavedProjectState('workspace');
        if (oldState?.workspaceRoot?.toLowerCase() === target.toLowerCase()) state = oldState;
      }
      if (!state?.entries?.length) {
        toastMessage(`Saved files for “${target}” are unavailable in this browser. Reopen its project ZIP to restore it.`);
        return;
      }
      workspaceRoot = state.workspaceRoot || target;
      workspaceEntries = new Map(state.entries.map(entry => [entry.path, { bytes: new Uint8Array(entry.bytes), text: entry.text }]));
      openFiles = [...(state.openFiles || [])];
      activeFile = state.activeFile || '';
      rememberRecentProject(workspaceRoot);
      setProjectExplorerVisible(true);
      activateWorkspace(openFiles, activeFile);
      await persistWorkspace();
      await captureHistory('Opened recent project');
      toastMessage(`Opened recent project “${workspaceRoot}”.`);
    } catch (error) {
      console.error('Recent project could not be opened:', error);
      toastMessage(`Could not open recent project: ${error.message}`);
    }
  }
  function historyStorageKey() { return `history:${workspaceRoot || 'Project'}`; }
  async function readHistory() {
    const db = await dbPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('state', 'readonly');
      const req = tx.objectStore('state').get(historyStorageKey());
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });
  }
  async function writeHistory(history) {
    const db = await dbPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('state', 'readwrite');
      tx.objectStore('state').put(history.slice(0, HISTORY_LIMIT), historyStorageKey());
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }
  function workspaceFingerprint() {
    const rows = [...workspaceEntries.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    return rows.map(([path, entry]) => `${path}:${entry.bytes.length}:${crc32(entry.bytes)}`).join('|');
  }
  async function captureHistory(label = 'Saved version') {
    if (!workspaceEntries.size) return;
    try {
      const fingerprint = workspaceFingerprint();
      const history = await readHistory();
      if (history[0]?.fingerprint === fingerprint) return;
      const snapshot = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        timestamp: new Date().toISOString(), label, fingerprint,
        workspaceRoot,
        activeFile,
        openFiles: [...openFiles],
        entries: [...workspaceEntries.entries()].map(([path, entry]) => ({ path, bytes: new Uint8Array(entry.bytes), text: entry.text }))
      };
      await writeHistory([snapshot, ...history].slice(0, HISTORY_LIMIT));
    } catch (error) {
      console.warn('Local History could not save this snapshot:', error);
      toastMessage('Local History could not save a snapshot. Browser storage may be full.');
    }
  }
  function scheduleHistorySnapshot(label = 'Auto-save') {
    clearTimeout(historyTimer);
    const fileLabel = activeFile ? `${label}: ${activeFile.split('/').pop()}` : label;
    historyTimer = setTimeout(() => captureHistory(fileLabel), 1400);
  }
  async function openLocalHistory() {
    genericMenu.classList.add('hidden');
    openBottom('Local History', '', 'Saved versions stored in this browser');
    bottomBody.replaceChildren();
    const list = document.createElement('div');
    list.className = 'history-list';
    bottomBody.appendChild(list);
    try {
      const history = await readHistory();
      if (!history.length) {
        const empty = document.createElement('div');
        empty.className = 'history-empty';
        empty.textContent = 'No local history yet. Imported projects and saved edits will create snapshots here.';
        list.appendChild(empty);
        return;
      }
      for (const snapshot of history) {
        const row = document.createElement('div');
        row.className = 'history-row';
        const details = document.createElement('div');
        details.className = 'history-details';
        const title = document.createElement('strong');
        title.textContent = snapshot.label || 'Saved version';
        const meta = document.createElement('small');
        meta.textContent = `${new Date(snapshot.timestamp).toLocaleString()} · ${snapshot.entries?.length || 0} files`;
        details.append(title, meta);
        const restore = document.createElement('button');
        restore.className = 'history-restore';
        restore.type = 'button';
        restore.textContent = 'Restore';
        restore.addEventListener('click', async () => {
          if (!confirm(`Restore this version of ${snapshot.workspaceRoot || workspaceRoot}? Current unsaved changes will be replaced.`)) return;
          workspaceRoot = snapshot.workspaceRoot || workspaceRoot;
          workspaceEntries = new Map((snapshot.entries || []).map(entry => [entry.path, { bytes: new Uint8Array(entry.bytes), text: entry.text }]));
          openFiles = [...(snapshot.openFiles || [])];
          activeFile = snapshot.activeFile || '';
          activateWorkspace(openFiles, activeFile);
          await persistWorkspace();
          toastMessage('Local History version restored.');
          openLocalHistory();
        });
        row.append(details, restore);
        list.appendChild(row);
      }
    } catch (error) {
      const empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.textContent = `Could not load local history: ${error.message}`;
      list.appendChild(empty);
    }
  }

  function langFor(path) { const ext=path.split('.').pop().toLowerCase(); return ({kt:'kotlin',kts:'kotlin',java:'java',xml:'xml',json:'json',css:'css',js:'javascript',html:'html',md:'text',txt:'text',gradle:'kotlin',toml:'toml',properties:'text',yml:'text',yaml:'text',env:'env'})[ext] || 'text'; }
  function basename(path) { return path.split('/').pop() || path; }
  function findMainActivityPath(paths) {
    const matches = [...paths].filter(path => /(^|\/)MainActivity\.(?:kt|java)$/i.test(path));
    return matches.find(path => /(^|\/)src\/main\//i.test(path))
      || matches.find(path => /\.kt$/i.test(path))
      || matches[0]
      || '';
  }
  function expandTreeToMainActivity(filePath) {
    if (!filePath || currentViewMode === 'packages') return;
    const tree = $('#treeScroll');
    if (!tree) return;
    const parts = filePath.split('/');
    const folderRows = $$('.tree-row[data-node][data-folder]', tree);
    for (let i = 1; i < parts.length; i++) {
      const folderPath = parts.slice(0, i).join('/');
      const row = folderRows.find(candidate => candidate.dataset.folder === folderPath);
      if (row && !row.classList.contains('expanded')) setExpanded(row, true);
    }
    const fileRow = $$('.file-row[data-file]', tree).find(row => row.dataset.file === filePath);
    fileRow?.scrollIntoView({ block: 'nearest' });
  }
  function isTextPath(path, bytes) { const ext=basename(path).split('.').pop().toLowerCase(); const known=['kt','kts','java','xml','json','css','js','html','md','txt','gradle','toml','properties','yml','yaml','env','pro','sh','bat','sql','svg']; if (known.includes(ext) || ['.gitignore','.editorconfig','gradlew','gradlew.bat'].includes(basename(path))) return !bytes.slice(0,4096).includes(0); return !bytes.slice(0,4096).includes(0) && bytes.length < 2_000_000; }
  async function inflateRaw(bytes) { if (!('DecompressionStream' in window)) throw new Error('This browser lacks ZIP decompression support. Use a recent Chrome or Edge.'); const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')); return new Uint8Array(await new Response(stream).arrayBuffer()); }
  function u16(view, offset) { return view.getUint16(offset, true); } function u32(view, offset) { return view.getUint32(offset, true); }
  async function readZip(arrayBuffer) {
    const bytes=new Uint8Array(arrayBuffer), view=new DataView(arrayBuffer); let eocd=-1;
    for(let i=Math.max(0,bytes.length-65557);i<=bytes.length-22;i++){if(u32(view,i)===0x06054b50)eocd=i;}
    if(eocd<0) throw new Error('This file does not look like a valid ZIP archive.');
    const count=u16(view,eocd+10), cdOffset=u32(view,eocd+16); let pos=cdOffset; const out=new Map();
    for(let i=0;i<count;i++){if(u32(view,pos)!==0x02014b50) throw new Error('ZIP directory is invalid or unsupported.'); const method=u16(view,pos+10), compSize=u32(view,pos+20), nameLen=u16(view,pos+28), extraLen=u16(view,pos+30), commentLen=u16(view,pos+32), localOffset=u32(view,pos+42); const name=new TextDecoder().decode(bytes.slice(pos+46,pos+46+nameLen)); pos+=46+nameLen+extraLen+commentLen; if(name.endsWith('/')) continue; if(name.startsWith('/')||name.split('/').includes('..')) throw new Error('Unsafe path in ZIP: '+name); if(u32(view,localOffset)!==0x04034b50) throw new Error('ZIP entry header is invalid: '+name); const ln=u16(view,localOffset+26), le=u16(view,localOffset+28), start=localOffset+30+ln+le; const compressed=bytes.slice(start,start+compSize); let data; if(method===0)data=compressed; else if(method===8)data=await inflateRaw(compressed); else throw new Error('Unsupported ZIP compression method '+method+' in '+name); out.set(name,{bytes:data,text:isTextPath(name,data)}); }
    if(!out.size) throw new Error('The ZIP archive contains no files.'); return out;
  }
  const crcTable=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);t[n]=c>>>0;}return t;})();
  function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
  function put16(a,o,v){a[o]=v&255;a[o+1]=(v>>>8)&255;} function put32(a,o,v){put16(a,o,v&65535);put16(a,o+2,v>>>16);}
  function createZip(entries){const locals=[],centrals=[];let offset=0;const enc=new TextEncoder(); for(const [name,entry] of entries){const n=enc.encode(name),d=entry.bytes,crc=crc32(d),l=new Uint8Array(30+n.length+d.length);put32(l,0,0x04034b50);put16(l,4,20);put16(l,6,0x0800);put16(l,8,0);put32(l,14,crc);put32(l,18,d.length);put32(l,22,d.length);put16(l,26,n.length);l.set(n,30);l.set(d,30+n.length);locals.push(l);const c=new Uint8Array(46+n.length);put32(c,0,0x02014b50);put16(c,4,20);put16(c,6,20);put16(c,8,0x0800);put16(c,10,0);put32(c,16,crc);put32(c,20,d.length);put32(c,24,d.length);put16(c,28,n.length);put32(c,42,offset);c.set(n,46);centrals.push(c);offset+=l.length;}const cdSize=centrals.reduce((n,c)=>n+c.length,0),end=new Uint8Array(22);put32(end,0,0x06054b50);put16(end,8,entries.length);put16(end,10,entries.length);put32(end,12,cdSize);put32(end,16,offset);return new Blob([...locals,...centrals,end],{type:'application/zip'});}
  function activateWorkspace(preferredTabs, preferredActive) {
    // Keep .gitignore visible/editable in Android Gradle workspaces even when
    // the imported ZIP omitted it. Place it beside settings.gradle(.kts).
    const settingsPath = [...workspaceEntries.keys()].find(p => /(^|\/)settings\.gradle(?:\.kts)?$/i.test(p));
    const rootPrefix = settingsPath ? settingsPath.slice(0, settingsPath.lastIndexOf('/') + 1) : '';
    const gitignorePath = `${rootPrefix}.gitignore`;
    const hasGradleRoot = Boolean(settingsPath) || [...workspaceEntries.keys()].some(p => /(^|\/)build\.gradle(?:\.kts)?$/i.test(p));
    if (hasGradleRoot && !workspaceEntries.has(gitignorePath)) {
      const gitignoreText = '.gradle/\n/local.properties\n/.idea/\n/build/\n/app/build/\n';
      const bytes = new TextEncoder().encode(gitignoreText);
      workspaceEntries.set(gitignorePath, { bytes, text: true });
    }
    samples = {}; const textPaths=[]; for(const [path,entry] of workspaceEntries){if(entry.text){samples[path]={lang:langFor(path),path:path.split('/'),position:'1:1',warnings:0,checks:0,code:new TextDecoder().decode(entry.bytes)};textPaths.push(path);}}
    if(!textPaths.length) throw new Error('The ZIP contains no editable text/source files.'); fileNames=textPaths;
    const mainActivityPath = findMainActivityPath(textPaths);
    const first = preferredActive && samples[preferredActive]
      ? preferredActive
      : mainActivityPath || textPaths.find(x=>/\.(kt|kts|java|xml|html|js|css|json|md|txt)$/i.test(x)) || textPaths[0];
    openFiles=(preferredTabs||[]).filter(x=>samples[x]); if(!openFiles.length)openFiles=[first]; activeFile=samples[preferredActive]?preferredActive:openFiles[0];
    renderProjectTree(); renderCode(activeFile); renderTabs(); scheduleSave();
    const chip=$('#projectChip'); if(chip){const span=chip.querySelector('span:nth-child(2)');if(span)span.textContent=workspaceRoot;}
    rememberRecentProject(workspaceRoot);
  }
  let targetSelectedFolder = '';

  function addFileToWorkspace(path, content, isText = true) {
    const bytes = isText ? new TextEncoder().encode(content) : new Uint8Array();
    workspaceEntries.set(path, { bytes, text: isText });
    if (isText) {
      samples[path] = { lang: langFor(path), path: path.split('/'), position: '1:1', warnings: 0, checks: 0, code: content };
    }
    renderProjectTree();
    if (isText) openFile(path);
    persistWorkspace();
    toastMessage(`Added ${basename(path)}`);
  }

  function showItemContextMenu(buttonEl, path) {
    let menu = $('.tree-context-menu');
    if (menu) menu.remove();

    menu = document.createElement('div');
    menu.className = 'tree-context-menu';
    menu.innerHTML = `
      <div class="tree-context-item" data-action="new-file">📄 New File</div>
      <div class="tree-context-item" data-action="new-folder">📁 New Folder</div>
      <div class="tree-context-item" data-action="import-file">⬆ Import File(s)</div>
      <div class="tree-context-item" data-action="import-image">🖼 Import Image</div>
      <div class="tree-context-item" data-action="rename">✏️ Rename</div>
      <div class="tree-context-item" data-action="delete" style="color:var(--red);">🗑 Delete</div>
    `;

    const rect = buttonEl.getBoundingClientRect();
    menu.style.top = `${rect.bottom + window.scrollY}px`;
    menu.style.left = `${Math.min(rect.left, window.innerWidth - 160)}px`;

    menu.addEventListener('click', async (e) => {
      const item = e.target.closest('.tree-context-item');
      if (!item) return;
      const action = item.dataset.action;
      menu.remove();

      if (action === 'new-file') {
        targetSelectedFolder = path;
        $('#btn-tree-new-file')?.click();
      } else if (action === 'new-folder') {
        targetSelectedFolder = path;
        $('#btn-tree-new-folder')?.click();
      } else if (action === 'import-file') {
        targetSelectedFolder = path;
        $('#input-import-file')?.click();
      } else if (action === 'import-image') {
        targetSelectedFolder = path;
        $('#input-import-image')?.click();
      } else if (action === 'rename') {
        const newName = prompt('Enter new name:', basename(path));
        if (!newName) return;
        const dir = path.substring(0, path.lastIndexOf('/'));
        const newPath = dir ? `${dir}/${newName}` : newName;
        const data = workspaceEntries.get(path);
        if (data) {
          workspaceEntries.delete(path);
          workspaceEntries.set(newPath, data);
          if (samples[path]) {
            samples[newPath] = samples[path];
            delete samples[path];
          }
          renderProjectTree();
          persistWorkspace();
          toastMessage(`Renamed to ${newName}`);
        }
      } else if (action === 'delete') {
        if (confirm(`Delete ${basename(path)}?`)) {
          workspaceEntries.delete(path);
          delete samples[path];
          openFiles = openFiles.filter(f => f !== path);
          if (activeFile === path) activeFile = openFiles[0] || '';
          renderProjectTree();
          if (activeFile) renderCode(activeFile);
          persistWorkspace();
          toastMessage(`Deleted ${basename(path)}`);
        }
      }
    });

    document.body.appendChild(menu);
    const dismiss = (e) => {
      if (!menu.contains(e.target)) {
        menu.remove();
        document.removeEventListener('click', dismiss);
      }
    };
    setTimeout(() => document.addEventListener('click', dismiss), 50);
  }

  function bindTreeActionButtons() {
    const btnNewFile = $('#btn-tree-new-file');
    if (btnNewFile && !btnNewFile.dataset.bound) {
      btnNewFile.dataset.bound = 'true';
      btnNewFile.addEventListener('click', () => {
        const fileName = prompt('Enter new file name:', 'NewFile.kt');
        if (!fileName) return;
        const fullPath = targetSelectedFolder ? `${targetSelectedFolder}/${fileName}` : fileName;
        addFileToWorkspace(fullPath, '');
      });
    }

    const btnNewFolder = $('#btn-tree-new-folder');
    if (btnNewFolder && !btnNewFolder.dataset.bound) {
      btnNewFolder.dataset.bound = 'true';
      btnNewFolder.addEventListener('click', () => {
        const folderName = prompt('Enter new folder name:', 'newfolder');
        if (!folderName) return;
        const fullPath = targetSelectedFolder ? `${targetSelectedFolder}/${folderName}/.keep` : `${folderName}/.keep`;
        addFileToWorkspace(fullPath, '');
      });
    }

    const btnImportFile = $('#btn-tree-import-file');
    const inputImportFile = $('#input-import-file');
    if (btnImportFile && inputImportFile && !btnImportFile.dataset.bound) {
      btnImportFile.dataset.bound = 'true';
      btnImportFile.addEventListener('click', () => inputImportFile.click());
      inputImportFile.addEventListener('change', async (e) => {
        for (const file of e.target.files) {
          const text = await file.text();
          const fullPath = targetSelectedFolder ? `${targetSelectedFolder}/${file.name}` : file.name;
          addFileToWorkspace(fullPath, text);
        }
        inputImportFile.value = '';
      });
    }

    const btnImportFolder = $('#btn-tree-import-folder');
    const inputImportFolder = $('#input-import-folder');
    if (btnImportFolder && inputImportFolder && !btnImportFolder.dataset.bound) {
      btnImportFolder.dataset.bound = 'true';
      btnImportFolder.addEventListener('click', () => inputImportFolder.click());
      inputImportFolder.addEventListener('change', async (e) => {
        for (const file of e.target.files) {
          const text = await file.text();
          const relPath = file.webkitRelativePath || file.name;
          const fullPath = targetSelectedFolder ? `${targetSelectedFolder}/${relPath}` : relPath;
          addFileToWorkspace(fullPath, text);
        }
        inputImportFolder.value = '';
      });
    }

    const btnImportImage = $('#btn-tree-import-image');
    const inputImportImage = $('#input-import-image');
    if (btnImportImage && inputImportImage && !btnImportImage.dataset.bound) {
      btnImportImage.dataset.bound = 'true';
      btnImportImage.addEventListener('click', () => inputImportImage.click());
      inputImportImage.addEventListener('change', async (e) => {
        for (const file of e.target.files) {
          const reader = new FileReader();
          reader.onload = () => {
            const targetDir = targetSelectedFolder || 'app/src/main/res/drawable';
            const fullPath = `${targetDir}/${file.name}`;
            addFileToWorkspace(fullPath, reader.result, false);
          };
          reader.readAsDataURL(file);
        }
        inputImportImage.value = '';
      });
    }

    const btnRefresh = $('#btn-tree-refresh');
    if (btnRefresh && !btnRefresh.dataset.bound) {
      btnRefresh.dataset.bound = 'true';
      btnRefresh.addEventListener('click', () => {
        renderProjectTree();
        toastMessage('Refreshed file explorer.');
      });
    }
  }

  let currentViewMode = 'android'; // 'android', 'project_files', 'packages'

  function addVirtualGradleBuildFolders(nodes, paths) {
    const isGradleProject = paths.some(p => /(^|\/)settings\.gradle(?:\.kts)?$/i.test(p)) || paths.some(p => /(^|\/)build\.gradle(?:\.kts)?$/i.test(p));
    if (!isGradleProject) return;
    const addDirectory = (path, depth) => {
      if (nodes.has(path)) return;
      const parts = path.split('/');
      const name = parts[parts.length - 1];
      nodes.set(path, { path, name, isFile: false, depth, children: [], virtual: true });
      if (parts.length > 1) {
        const parentPath = parts.slice(0, -1).join('/');
        const parent = nodes.get(parentPath);
        if (parent && !parent.children.includes(path)) parent.children.push(path);
      }
    };
    // The root build folder is created by Gradle; app/build is created for the
    // Android module. Neither is populated with fake files in the workspace.
    addDirectory('build', 0);
    if (nodes.has('app') && !nodes.get('app').isFile) addDirectory('app/build', 1);
  }

  function treeNodeRank(node) {
    if (node?.isFile && node.name.toLowerCase() === '.gitignore') return 3;
    const parentPath = node?.path?.includes('/') ? node.path.slice(0, node.path.lastIndexOf('/')) : '';
    if (node?.isFile && /^build\.gradle(?:\.kts)?$/i.test(node.name) && /(^|\/)app$/i.test(parentPath)) return 2;
    return node?.isFile ? 1 : 0; // folders first, then files
  }
  function compareTreePaths(pathA, pathB, nodes) {
    const a = nodes.get(pathA), b = nodes.get(pathB);
    const rankDiff = treeNodeRank(a) - treeNodeRank(b);
    if (rankDiff) return rankDiff;
    return String(a?.name || pathA).localeCompare(String(b?.name || pathB), undefined, { numeric: true, sensitivity: 'base' });
  }
  function sortTreeNodeChildren(nodes) {
    for (const node of nodes.values()) {
      if (node.children?.length) node.children.sort((a, b) => compareTreePaths(a, b, nodes));
    }
  }
  function renderProjectTree() {
    const tree = $('#treeScroll');
    if (!tree) return;

    const paths = [...workspaceEntries.keys()].sort((a,b) => a.localeCompare(b));

    if (currentViewMode === 'project_files') {
      const nodes = new Map();
      for (const path of paths) {
        const parts = path.split('/');
        let prefix = '';
        for (let i = 0; i < parts.length; i++) {
          const part = parts[i];
          prefix = prefix ? prefix + '/' + part : part;
          const isFile = i === parts.length - 1;
          if (!nodes.has(prefix)) nodes.set(prefix, { path: prefix, name: part, isFile, depth: i, children: [] });
          if (i > 0) {
            const parent = parts.slice(0, i).join('/');
            const parentNode = nodes.get(parent);
            if (parentNode && !parentNode.children.includes(prefix)) parentNode.children.push(prefix);
          }
        }
      }

      // Android Studio shows generated Gradle build folders after a build even
      // when their generated files are not part of the imported source ZIP.
      // Render those directories as virtual tree nodes only.
      addVirtualGradleBuildFolders(nodes, paths);
      sortTreeNodeChildren(nodes);
      const roots = [...nodes.values()].filter(n => !n.path.includes('/')).map(n => n.path).sort((a, b) => compareTreePaths(a, b, nodes));

      function drawPhysical(path) {
        const n = nodes.get(path);
        if (!n) return '';
        if (n.isFile) {
          const kind = fileKind(n.name);
          return `<div class="tree-row file-row" data-file="${escape(n.path)}" title="${escape(n.path)}"><span class="tree-indent"></span><span class="file-kind ${kind[1]}">${kind[0]}</span><span>${escape(n.name)}</span><button class="node-menu-btn" data-path="${escape(n.path)}" title="Options">⋮</button></div>`;
        }
        const id = 'n' + [...path].reduce((a,c) => ((a*31 + c.charCodeAt(0)) >>> 0), 7);
        const expanded = n.depth < 2;
        return `<div class="tree-row ${expanded ? 'expanded' : 'collapsed'}" data-node="${id}" data-folder="${escape(n.path)}"><button class="tree-chevron">${icon(expanded ? 'i-chevron-down' : 'i-chevron-right', 'tiny')}</button>${icon('i-folder', 'folder-icon')}<span>${escape(n.name)}</span><button class="node-menu-btn" data-path="${escape(n.path)}" title="Options">⋮</button></div><div class="tree-children ${expanded ? '' : 'hidden'}" data-parent="${id}">${n.children.map(drawPhysical).join('')}</div>`;
      }

      tree.innerHTML = roots.map(drawPhysical).join('') || '<div class="muted" style="padding:16px">Empty project</div>';
    } else if (currentViewMode === 'packages') {
      const pkgPaths = paths.filter(p => p.endsWith('.kt') || p.endsWith('.java'));
      tree.innerHTML = pkgPaths.map(p => `<div class="tree-row file-row" data-file="${escape(p)}" title="${escape(p)}"><span class="tree-indent"></span>${icon('i-code','folder-icon')}<span>${escape(p)}</span><button class="node-menu-btn" data-path="${escape(p)}" title="Options">⋮</button></div>`).join('') || '<div class="muted" style="padding:16px">No source packages found</div>';
    } else {
      const nodes = new Map();
      for (const path of paths) {
        const parts = path.split('/');
        let prefix = '';
        for (let i = 0; i < parts.length; i++) {
          const part = parts[i];
          prefix = prefix ? prefix + '/' + part : part;
          const isFile = i === parts.length - 1;
          if (!nodes.has(prefix)) nodes.set(prefix, { path: prefix, name: part, isFile, depth: i, children: [] });
          if (i > 0) {
            const parent = parts.slice(0, i).join('/');
            const parentNode = nodes.get(parent);
            if (parentNode && !parentNode.children.includes(prefix)) parentNode.children.push(prefix);
          }
        }
      }

      // Display the generated root/app build folders at their real hierarchy.
      addVirtualGradleBuildFolders(nodes, paths);
      sortTreeNodeChildren(nodes);
      const roots = [...nodes.values()].filter(n => !n.path.includes('/')).map(n => n.path).sort((a, b) => compareTreePaths(a, b, nodes));

      function drawLogical(path) {
        const n = nodes.get(path);
        if (!n) return '';
        if (n.isFile) {
          const kind = fileKind(n.name);
          return `<div class="tree-row file-row" data-file="${escape(n.path)}" title="${escape(n.path)}"><span class="tree-indent"></span><span class="file-kind ${kind[1]}">${kind[0]}</span><span>${escape(n.name)}</span><button class="node-menu-btn" data-path="${escape(n.path)}" title="Options">⋮</button></div>`;
        }
        const id = 'n' + [...path].reduce((a,c) => ((a*31 + c.charCodeAt(0)) >>> 0), 7);
        const expanded = n.depth < 1;
        return `<div class="tree-row ${expanded ? 'expanded' : 'collapsed'}" data-node="${id}" data-folder="${escape(n.path)}"><button class="tree-chevron">${icon(expanded ? 'i-chevron-down' : 'i-chevron-right', 'tiny')}</button>${icon('i-folder', 'folder-icon')}<span>${escape(n.name)}</span><button class="node-menu-btn" data-path="${escape(n.path)}" title="Options">⋮</button></div><div class="tree-children ${expanded ? '' : 'hidden'}" data-parent="${id}">${n.children.map(drawLogical).join('')}</div>`;
      }

      tree.innerHTML = roots.map(drawLogical).join('') || '<div class="muted" style="padding:16px">Empty project</div>';
    }

    bindTreeActionButtons();
    if (currentViewMode !== 'packages') expandTreeToMainActivity(findMainActivityPath([...workspaceEntries.keys()]));
  }

  // Bind tree click delegation ONCE
  const treeContainer = $('#treeScroll');
  if (treeContainer && !treeContainer.dataset.bound) {
    treeContainer.dataset.bound = 'true';
    treeContainer.addEventListener('click', e => {
      const chevron = e.target.closest('.tree-chevron');
      const folderRow = e.target.closest('.tree-row[data-node]');
      const fileRow = e.target.closest('.file-row[data-file]');
      const menuBtn = e.target.closest('.node-menu-btn');

      if (menuBtn) {
        e.stopPropagation();
        showItemContextMenu(menuBtn, menuBtn.dataset.path);
        return;
      }

      if (chevron && folderRow) {
        e.stopPropagation();
        setExpanded(folderRow, !folderRow.classList.contains('expanded'));
        return;
      }

      if (folderRow) {
        $$('.selected-folder', treeContainer).forEach(r => r.classList.remove('selected-folder'));
        folderRow.classList.add('selected-folder');
        targetSelectedFolder = folderRow.dataset.folder || '';
        setExpanded(folderRow, !folderRow.classList.contains('expanded'));
        return;
      }

      if (fileRow) {
        openFile(fileRow.dataset.file);
      }
    });
  }
  async function importZipFile(file){try{const parsed=await readZip(await file.arrayBuffer());workspaceEntries=parsed;workspaceRoot=(file.name||'Project.zip').replace(/\.zip$/i,'');openFiles=[];activeFile='';setProjectExplorerVisible(true);activateWorkspace([], '');await persistWorkspace();await captureHistory(`Imported ${file.name}`);toastMessage(`Imported ${file.name}: ${parsed.size} files. Edits auto-save in this browser.`);}catch(err){console.error(err);toastMessage('ZIP import failed: '+err.message);}}
  async function openBundledZip(){try{const response=await fetch('assets/zip/Support%20Admin.zip');if(!response.ok)throw new Error('Could not load bundled ZIP. Run the website from a local web server, or use Import ZIP to choose the file.');const blob=await response.blob();await importZipFile(new File([blob],'Support Admin.zip',{type:'application/zip'}));}catch(err){toastMessage(err.message||'Could not open bundled ZIP.');}}
  async function exportWorkspace(){if(!workspaceEntries.size){toastMessage('Import a ZIP before exporting.');return;}try{await persistWorkspace();const blob=createZip([...workspaceEntries.entries()]);const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=(workspaceRoot||'project')+'-edited.zip';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);toastMessage('Exported the current workspace as a ZIP.');}catch(err){toastMessage('ZIP export failed: '+err.message);}}
  $('#zipImportInput').addEventListener('change',e=>{const f=e.target.files?.[0];if(f)importZipFile(f);e.target.value='';});
  codeView.addEventListener('input',()=>{const sample=samples[activeFile];if(!sample)return;sample.code=codeView.innerText.replace(/\u00a0/g,' ');const entry=workspaceEntries.get(activeFile);if(entry&&entry.text)entry.bytes=new TextEncoder().encode(sample.code);scheduleSave();scheduleHistorySnapshot('Edited file');});
  window.addEventListener('beforeunload',()=>{if(saveTimer){clearTimeout(saveTimer);persistWorkspace();}});

  const escape = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  function toastMessage(message) {
    toast.textContent = message; toast.classList.add('show'); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
  }
  function icon(id, cls = '') { return `<svg class="icon ${cls}" aria-hidden="true"><use href="#${id}"/></svg>`; }
  function setProjectExplorerVisible(visible, persist = true) {
    const show = Boolean(visible);
    projectPaneEl?.classList.toggle('is-hidden', !show);
    projectPaneResizerEl?.classList.toggle('is-hidden', !show);
    const projectButton = $('.left-rail .rail-button[data-panel="project"]');
    projectButton?.classList.toggle('selected', show);
    projectButton?.setAttribute('aria-pressed', String(show));
    projectButton?.setAttribute('title', show ? 'Hide Project Explorer' : 'Show Project Explorer');
    if (persist) { try { localStorage.setItem(PROJECT_PANE_KEY, show ? 'true' : 'false'); } catch (_) {} }
  }
  function initializeProjectExplorerVisibility() {
    let visible = true;
    try { visible = localStorage.getItem(PROJECT_PANE_KEY) !== 'false'; } catch (_) {}
    setProjectExplorerVisible(visible, false);
  }
  function fileKind(file) {
    if (file.endsWith('.kt') || file.endsWith('.kts')) return ['K','kotlin-kind'];
    if (file.endsWith('.xml')) return ['M','xml-kind'];
    if (file.toLowerCase().includes('gradle')) return ['G','gradle-kind'];
    if (file.endsWith('.css')) return ['▰','text-kind'];
    if (file.endsWith('.json')) return ['◆','json-kind'];
    if (file.endsWith('.toml')) return ['T','toml-kind'];
    if (file === '.env') return ['E','text-kind'];
    if (file === 'Implementation Plan' || file === 'Task List') return ['M','text-kind'];
    return ['≡','text-kind'];
  }
  function tabIcon(file) {
    const [, cls] = fileKind(file);
    if (cls === 'gradle-kind') return '<span class="tab-icon"><img src="assets/gradle-mark.svg" alt="" /></span>';
    if (cls === 'kotlin-kind') return '<span class="tab-icon"><img src="assets/kotlin-mark.svg" alt="" /></span>';
    if (cls === 'xml-kind') return '<span class="tab-icon"><span class="file-kind xml-kind">M</span></span>';
    if (file.endsWith('.css')) return '<span class="tab-icon" style="color:#72a7ed;font-weight:800">▤</span>';
    if (file === '.env') return '<span class="tab-icon" style="color:#b6a875">•</span>';
    if (file.endsWith('.json')) return '<span class="tab-icon" style="color:#8db3e6">◆</span>';
    if (file.endsWith('.txt') || file === 'TODO' || file === 'Implementation Plan' || file === 'Task List') return '<span class="tab-icon" style="color:#929aa8">≡</span>';
    return `<span class="tab-icon">${icon('i-file')}</span>`;
  }
  function renderTabs() {
    tabsEl.innerHTML = '';
    openFiles.forEach(file => {
      const b = document.createElement('button');
      b.className = `editor-tab${file === activeFile ? ' active' : ''}`;
      b.setAttribute('role','tab'); b.setAttribute('aria-selected', String(file === activeFile)); b.title = file;
      b.innerHTML = `${tabIcon(file)}<span class="tab-label">${escape(basename(file))}</span><span class="tab-close" aria-label="Close ${escape(file)}">×</span>`;
      b.addEventListener('click', e => { if (e.target.classList.contains('tab-close')) { e.stopPropagation(); closeFile(file); } else openFile(file); });
      tabsEl.appendChild(b);
    });
    $('.editor-tab.active', tabsEl)?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  const keywords = 'package import data class private internal public protected object fun val var return override if else when try catch throw true false null this super suspend const lateinit for in is as interface enum companion by typealias while do break continue new static final void extends implements function let async await export default from'.split(' ');
  const knownTypes = 'String Boolean Int Long Double Float Unit File Bundle Context ComponentActivity HttpClient InetAddress UnknownHostException CloudBuildRequest CloudBuildResponse MainActivity Modifier MaterialTheme RepositoriesMode Composable List Map Set Throwable Exception Dns'.split(' ');
  function tokenClass(token, lang) {
    if (token.startsWith('//') || token.startsWith('#') || token.startsWith('/*')) return 'tok-comment';
    if (/^".*"$/.test(token) || /^'.*'$/.test(token) || /^`.*`$/.test(token)) return lang === 'xml' ? 'tok-value' : 'tok-string';
    if (/^@[\w.]+$/.test(token)) return 'tok-annotation';
    if (/^<\/?\??[A-Za-z][^>]*>$/.test(token)) return 'tok-tag';
    if (lang === 'xml' && /^[\w:.-]+$/.test(token)) return 'tok-attr';
    if (keywords.includes(token)) return 'tok-keyword';
    if (/^\d+(?:\.\d+)?$/.test(token)) return 'tok-number';
    if (knownTypes.includes(token) || /^[A-Z][A-Za-z0-9_]*$/.test(token)) return 'tok-type';
    if (/^[A-Za-z_][\w]*(?=\()/.test(token)) return 'tok-fn';
    if (lang === 'css' && token.startsWith('--')) return 'tok-attr';
    return '';
  }
  function highlight(line, lang) {
    if (!line) return '&nbsp;';
    const re = /(\/\/.*$|#.*$|\/\*.*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|@[\w.]+|<\/?\??[A-Za-z][^>]*>|\b(?:package|import|data|class|private|internal|public|protected|object|fun|val|var|return|override|if|else|when|try|catch|throw|true|false|null|this|super|suspend|const|lateinit|for|in|is|as|interface|enum|companion|by|typealias|while|do|break|continue|new|static|final|void|extends|implements|function|let|async|await|export|default|from)\b|\b\d+(?:\.\d+)?\b|\b[A-Z][A-Za-z0-9_]*\b|\b[A-Za-z_][\w]*(?=\s*\()|--[A-Za-z_][\w-]*|#[0-9A-Fa-f]{3,8}|[A-Za-z_][\w-]*(?=\s*=))/g;
    let out = '', last = 0, m;
    while ((m = re.exec(line)) !== null) {
      out += escape(line.slice(last, m.index));
      let cls = tokenClass(m[0], lang);
      if (lang === 'xml' && m[0].startsWith('<')) cls = 'tok-tag';
      if (lang === 'css' && /^#[0-9A-Fa-f]/.test(m[0])) cls = 'tok-number';
      if (lang === 'json' && /^"/.test(m[0])) cls = 'tok-string';
      if (lang === 'env' && /^[A-Z_]+$/.test(m[0])) cls = 'tok-attr';
      out += cls ? `<span class="${cls}">${escape(m[0])}</span>` : escape(m[0]);
      last = re.lastIndex;
    }
    out += escape(line.slice(last));
    return out || '&nbsp;';
  }
  function updateSelection(file) {
    $$('.file-row').forEach(row => row.classList.toggle('selected-file', row.dataset.file === file));
  }
  function renderCode(file) {
    const sample = samples[file] || {lang:langFor(file),path:file.split('/'),position:'1:1',warnings:0,checks:0,code:`// No preview content is defined for ${file}.`};
    const lines = sample.code.replace(/\r\n/g,'\n').split('\n');
    const activeLine = file === 'AndroidManifest.xml' ? Math.min(25, lines.length - 1) : Math.min(53, lines.length - 1);
    gutter.innerHTML = lines.map((_,i) => `<div class="line-number${i === activeLine ? ' active' : ''}">${i+1}</div>`).join('');
    codeView.innerHTML = lines.map((line,i) => `<span class="code-line${i === activeLine ? ' active-line' : ''}">${highlight(line,sample.lang)}</span>`).join('');
    const path = sample.path;
    $('#breadcrumbs').innerHTML = path.map((part,i) => `${i ? icon('i-chevron-right','tiny') : ''}<span>${escape(part)}</span>`).join('');
    if ($('#breadcrumbs').lastElementChild) $('#breadcrumbs').lastElementChild.innerHTML = `<strong>${escape(path[path.length-1])}</strong>`;
    $('#warningCount').textContent = sample.warnings;
    $('#checkCount').textContent = sample.checks;
    $('#caretPosition').textContent = sample.position;
    $('#statusFileName').textContent = basename(file);
    const kind = fileKind(basename(file)); const fileIcon = $('.status-file .file-kind');
    fileIcon.className = `file-kind ${kind[1]}`; fileIcon.textContent = kind[0];
    codeView.dataset.language = sample.lang;
    if (file === 'AndroidManifest.xml') $('.editor-content').scrollTop = 0;
    updateSelection(file); renderTabs();
  }
  function openFile(file) {
    if (!samples[file]) { toastMessage('That file is not an editable text file.'); return; }
    if (!openFiles.includes(file)) openFiles.push(file);
    activeFile = file; renderCode(file); scheduleSave();
  }
  function closeFile(file) {
    if (openFiles.length < 2) { toastMessage('At least one editor tab must remain open.'); return; }
    const idx = openFiles.indexOf(file); openFiles = openFiles.filter(x => x !== file);
    if (activeFile === file) activeFile = openFiles[Math.max(0,idx-1)] || openFiles[0];
    renderCode(activeFile); scheduleSave();
  }
  function setExpanded(row, value) {
    const id = row.dataset.node; const children = $(`.tree-children[data-parent="${id}"]`);
    if (!children) return;
    children.classList.toggle('hidden', !value); row.classList.toggle('expanded',value); row.classList.toggle('collapsed',!value);
    $('use', row.querySelector('.tree-chevron'))?.setAttribute('href',value ? '#i-chevron-down' : '#i-chevron-right');
  }
  $$('.tree-row[data-node]').forEach(row => row.addEventListener('click', event => {
    if (event.target.closest('.tree-chevron') || !event.target.closest('button')) setExpanded(row,!row.classList.contains('expanded'));
  }));
  $('#treeScroll').addEventListener('click', e => { const row=e.target.closest('.file-row[data-file]'); if(row) openFile(row.dataset.file); });
  $('#expandTree')?.addEventListener('click', () => {
    $$('.tree-row[data-node]', $('#treeScroll')).forEach(row => setExpanded(row, true));
    toastMessage('All project folders expanded.');
  });
  $('#collapseTree')?.addEventListener('click', () => {
    $$('.tree-row[data-node]', $('#treeScroll')).forEach(row => setExpanded(row, false));
    toastMessage('All project folders collapsed, including the root folder.');
  });

  let terminalLog = '';
  try { terminalLog = localStorage.getItem(TERMINAL_LOG_KEY) || ''; } catch (_) {}
  let activeBuildRunId = null;
  let activeBuildRequestId = '';
  let cancellationRequestedForRequestId = '';
  let activeBuildServer = selectedBuildServer || 'auto';
  let buildSubmitController = null;
  let requestPollTimer = null;
  try { activeBuildRequestId = localStorage.getItem(LAST_BUILD_REQUEST_KEY) || ''; activeBuildServer = localStorage.getItem(LAST_BUILD_SERVER_KEY) || activeBuildServer; } catch (_) {}
  let lastBuildSnapshot = '';
  let lastBuildLogsLoaded = false;
  let lastBuildLogText = '';
  let buildInProgress = false;
  let cancelRequested = false;
  let cancelRequestInFlight = false;
  let pollInFlight = false;
  let completedLogRetries = 0;
  let completionHandledRunId = null;
  let lastReportedStepStates = new Map();
  let lastReportedRunStatus = '';

  // Animated CLI-style loading dots while packaging, uploading, or building.
  // The text remains the real current status; only the trailing animation is decorative.
  function setBuildLoading(isLoading) {
    bottomSubtitle.classList.remove('is-loading');
    bottomSubtitle.setAttribute('aria-busy', isLoading ? 'true' : 'false');
    bottomBody.classList.toggle('is-loading', Boolean(isLoading) && bottomTitle.textContent === 'Terminal');
    bottomBody.setAttribute('aria-busy', isLoading ? 'true' : 'false');
  }

  function reportBuildStage(message) {
    const line = `[${new Date().toLocaleTimeString()}] ${message}`;
    // Avoid duplicate stage lines across the 5-second polling cycle.
    const normalized = line.replace(/^\[[^\]]+\] /, '');
    if (lastBuildSnapshot === normalized) return;
    lastBuildSnapshot = normalized;
    appendTerminal(line);
  }

  function saveTerminalLog() {
    try { localStorage.setItem(TERMINAL_LOG_KEY, terminalLog.slice(-1_500_000)); } catch (_) { /* Keep the current-session output if storage is unavailable. */ }
  }
  function openBottom(title, body = '', subtitle = 'GitHub Actions build monitor') {
    bottomPanel.classList.add('open');
    $('#bottomResizer').style.display = 'block';
    bottomTitle.textContent = title;
    bottomSubtitle.textContent = subtitle;
    setBuildLoading(buildInProgress);
    bottomBody.replaceChildren();
    if (title === 'Terminal') {
      bottomBody.textContent = terminalLog || body || (buildInProgress ? '' : 'No Gradle build output yet. Start a build to stream the actual Build Android APK with Gradle step logs here.');
      bottomBody.classList.toggle('is-loading', buildInProgress);
      setTimeout(() => restoreLastBuildArtifacts(), 0);
    } else {
      bottomBody.textContent = body || '';
      bottomBody.classList.remove('is-loading');
    }
    $('#artifactDownloads').replaceChildren();
    bottomBody.scrollTop = bottomBody.scrollHeight;
  }
  function appendTerminal(line) {
    const current = terminalLog || (bottomTitle.textContent === 'Terminal' ? bottomBody.textContent : '');
    terminalLog = `${current ? current.replace(/\s*$/, '') + '\n' : ''}${String(line)}`.slice(-1_500_000);
    saveTerminalLog();
    if (bottomTitle.textContent === 'Terminal') {
      bottomBody.textContent = terminalLog;
      bottomBody.classList.toggle('is-loading', buildInProgress);
      bottomBody.scrollTop = bottomBody.scrollHeight;
    }
  }
  function appendNewBuildLogText(text) {
    const normalized = String(text || '').replace(/\r\n/g, '\n');
    if (!normalized) return;
    let chunk = '';
    if (!lastBuildLogText) {
      chunk = normalized;
    } else if (normalized.startsWith(lastBuildLogText)) {
      chunk = normalized.slice(lastBuildLogText.length);
    } else {
      // GitHub may regenerate the beginning of an in-progress log. Append only
      // the content after its longest common prefix to avoid replaying the log.
      let common = 0;
      const limit = Math.min(lastBuildLogText.length, normalized.length);
      while (common < limit && lastBuildLogText.charCodeAt(common) === normalized.charCodeAt(common)) common++;
      chunk = normalized.slice(common);
    }
    lastBuildLogText = normalized;
    if (!chunk) return;
    const base = terminalLog.replace(/\s*$/, '');
    terminalLog = `${base ? base + (chunk.startsWith('\n') ? '' : '\n') : ''}${chunk}`.slice(-1_500_000);
    saveTerminalLog();
    if (bottomTitle.textContent === 'Terminal') {
      bottomBody.textContent = terminalLog;
      bottomBody.classList.toggle('is-loading', buildInProgress);
      bottomBody.scrollTop = bottomBody.scrollHeight;
    }
  }
  $('#copyTerminalLogs').addEventListener('click', async () => {
    const selected = window.getSelection()?.toString().trim();
    const value = selected || terminalLog || bottomBody.innerText || '';
    if (!value) { toastMessage('No build-job logs have arrived yet.'); return; }
    try { await navigator.clipboard.writeText(value); toastMessage(selected ? 'Selected build log text copied.' : 'Build logs copied.'); }
    catch (_) { toastMessage('Clipboard access was blocked. Select the log text and press Ctrl+C.'); }
  });
  $('#openActionsPage').addEventListener('click', () => window.open(ACTIONS_URL, '_blank', 'noopener'));
  $('#closeBottomWindow').addEventListener('click', () => { bottomPanel.classList.remove('open'); $('#bottomResizer').style.display = 'none'; });

  function isLocalPageHost() {
    return ['localhost', '127.0.0.1', '::1'].includes(String(location.hostname || '').toLowerCase());
  }
  function buildBridgeConnectionMessage(cause) {
    if (location.protocol === 'file:') {
      return 'The website was opened directly as a file. Start the Node.js bridge from the project server folder with npm start, then open http://localhost:8787. Keep .env in the local project root; do not commit it to GitHub.';
    }
    if (!isLocalPageHost() && !configuredApiBase) {
      return `No remote build API is configured for ${location.origin}. To avoid the browser's local-device permission prompt, this published page does not contact localhost. Deploy the Node.js build bridge to a reachable HTTPS host, then set <meta name="build-api-base" content="https://YOUR-API-HOST"> in index.html and configure the backend WEB_ORIGIN to ${location.origin}. Until that backend is configured, builds cannot start from the published site. For local builds, run npm start in the server folder and open http://localhost:8787. Keep .env private; do not upload it to GitHub.`;
    }
    return `Cannot reach the build bridge at ${API_BASE}. In PowerShell, open the project folder, run cd server and npm start, then open http://localhost:8787. If the bridge is running, check that port 8787 is listening and that the page origin is allowed by WEB_ORIGIN. The local root .env is read by the Node server; it does not belong in the GitHub repository. Original error: ${cause?.message || 'network request failed'}.`;
  }
  let buildAccessPassword = '';
  async function fetchBuildApi(path, options = {}) {
    if (!API_BASE) throw new Error(buildBridgeConnectionMessage(new Error('No build API configured')));
    const send = async () => {
      const headers = new Headers(options.headers || {});
      if (buildAccessPassword) headers.set('X-Build-Access', buildAccessPassword);
      const currentUser = window.apkFirebase?.auth?.currentUser || window.apkFirebaseUser;
      if (currentUser && typeof currentUser.getIdToken === 'function') {
        try { headers.set('Authorization', `Bearer ${await currentUser.getIdToken()}`); }
        catch (error) { throw new Error(`Could not refresh Firebase login token: ${error.message || error}`); }
      }
      const requestMatch = String(path).match(/^\/api\/build\/requests\/([^/?]+)/);
      const requestIdFromPath = requestMatch ? decodeURIComponent(requestMatch[1]) : '';
      if (requestIdFromPath) headers.set('X-Build-Request-Id', requestIdFromPath);
      else if (activeBuildRequestId && String(path).startsWith('/api/build/')) headers.set('X-Build-Request-Id', activeBuildRequestId);
      if (String(path).startsWith('/api/build/')) headers.set('X-Build-Server', activeBuildServer && activeBuildServer !== 'auto' ? activeBuildServer : selectedBuildServer || 'auto');
      try { return await fetch(`${API_BASE}${path}`, { ...options, headers }); }
      catch (error) {
        if (error?.name === 'AbortError') throw error;
        throw new Error(buildBridgeConnectionMessage(error));
      }
    };
    let response = await send();
    if (response.status === 401) {
      const firstError = await response.clone().json().catch(() => ({}));
      const passwordRequired = /build access password required or incorrect/i.test(String(firstError.error || firstError.message || ''));
      if (!passwordRequired) throw new Error(firstError.error || firstError.message || 'Sign in with your Firebase account before using this build endpoint.');
      const entered = window.prompt('Enter the build access password configured by the website administrator:');
      if (!entered) throw new Error('Build access password was not entered.');
      buildAccessPassword = entered;
      response = await send();
      if (response.status === 401) {
        const retryError = await response.clone().json().catch(() => ({}));
        if (/build access password required or incorrect/i.test(String(retryError.error || retryError.message || ''))) {
          buildAccessPassword = '';
          throw new Error('Incorrect build access password.');
        }
      }
    }
    return response;
  }
  async function buildApi(path, options = {}) {
    const response = await fetchBuildApi(path, options);
    const type = response.headers.get('content-type') || '';
    const data = type.includes('application/json') ? await response.json() : await response.text();
    if (!response.ok) {
      if (response.status === 405) {
        throw new Error(`Build API returned HTTP 405 at ${response.url}. This usually means the page was opened on a static server rather than the Node bridge. Start the bridge with cd server then npm start, and open http://localhost:8787.`);
      }
      const error = new Error((data && (data.error || data.message)) || `Build API request failed (HTTP ${response.status}).`);
      error.status = response.status; error.code = data && data.code; error.data = data;
      throw error;
    }
    return { response, data };
  }
  function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
    return `${(value / (1024 * 1024)).toFixed(2)} MB`;
  }
  function setRunButtonState(isBuilding, isCancelling = false) {
    const button = $('#runButton');
    if (!button) return;
    button.classList.toggle('is-building', Boolean(isBuilding));
    button.classList.toggle('is-cancelling', Boolean(isCancelling));
    const icon = $('use', button);
    if (icon) icon.setAttribute('href', isBuilding ? '#i-stop' : '#i-play');
    button.title = isBuilding
      ? (isCancelling ? 'Stopping build… cancellation requested' : 'Stop the active GitHub Actions build')
      : 'Build Debug APK with GitHub Actions';
    button.setAttribute('aria-label', isBuilding ? (isCancelling ? 'Cancellation requested' : 'Stop build') : 'Build Debug APK');
    button.setAttribute('aria-busy', isCancelling ? 'true' : 'false');
  }
  function refreshBuildAvailability() {
    const button = $('#runButton');
    if (!button || buildInProgress) return;
    const currentUser = window.apkFirebase?.auth?.currentUser || window.apkFirebaseUser;
    const entitlement = window.apkBuildEntitlement || { ready: false, canBuild: false, reason: 'Unable to verify your account.' };
    const reason = !currentUser ? 'Please sign in to build an APK.' : window.apkAuthPairSyncReady !== true ? 'Synchronizing your account across websites. Try again in a moment.' : !entitlement.ready ? (entitlement.reason || 'Unable to verify your account. Please try again.') : !entitlement.canBuild ? (entitlement.reason || 'No build entitlement remains.') : '';
    button.title = reason || 'Build Debug APK with GitHub Actions';
    button.setAttribute('aria-description', reason || 'Uses your account daily quota first, then available build credits.');
    button.dataset.entitlementBlocked = reason ? 'true' : 'false';
  }
  async function downloadArtifact(runId, artifact, button) {
    if (!API_BASE) { toastMessage(buildBridgeConnectionMessage(new Error('No build API configured'))); return; }
    const old = button.textContent;
    button.disabled = true;
    button.textContent = 'Downloading APK…';
    try {
      const res = await fetchBuildApi(`/api/build/${encodeURIComponent(runId)}/artifacts/${encodeURIComponent(artifact.id)}`);
      if (!res.ok) {
        let message = `HTTP ${res.status}: Artifact download failed.`;
        try { const data = await res.json(); if (data.error) message = data.error; } catch (_) {}
        throw new Error(message);
      }
      const blob = await res.blob();
      const disposition = res.headers.get('content-disposition') || '';
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const fileName = match ? match[1] : `${artifact.name || 'app-debug'}.apk`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = fileName;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
      toastMessage(`Downloaded ${fileName} (${formatBytes(blob.size)}).`);
    } catch (error) { console.error(error); toastMessage(`APK download failed: ${error.message}`); }
    finally { button.disabled = false; button.textContent = old; }
  }
  function renderArtifacts(runId, artifacts) {
    if (bottomTitle.textContent !== 'Terminal') return;
    const container = $('#artifactDownloads');
    container.replaceChildren();
    for (const artifact of artifacts || []) {
      const button = document.createElement('button');
      button.className = 'artifact-download';
      button.type = 'button';
      button.textContent = `⬇ Download ${artifact.name || 'build artifact'} (checking APK size…)`;
      button.addEventListener('click', () => downloadArtifact(runId, artifact, button));
      container.appendChild(button);
      buildApi(`/api/build/${encodeURIComponent(runId)}/artifacts/${encodeURIComponent(artifact.id)}/metadata`)
        .then(({ data }) => {
          if (!button.isConnected) return;
          if (data.hasApk) {
            button.textContent = `⬇ Download ${data.apkFilename || `${artifact.name}.apk`} (${formatBytes(data.apkSizeBytes)})`;
            button.title = `Actual uncompressed APK size: ${formatBytes(data.apkSizeBytes)}`;
          } else {
            button.textContent = `⬇ Download ${artifact.name || 'artifact'} (${formatBytes(data.artifactZipSizeBytes)} artifact ZIP)`;
            button.title = 'No APK was found inside this artifact. The displayed size is the artifact ZIP size.';
          }
        })
        .catch(() => {
          const bytes = artifact.size_in_bytes || artifact.size || 0;
          button.textContent = `⬇ Download ${artifact.name || 'artifact'} (${formatBytes(bytes)} artifact ZIP)`;
          button.title = 'Metadata unavailable; size shown is the GitHub artifact ZIP, not the APK.';
        });
    }
  }
  async function restoreLastBuildArtifacts() {
    let runId = '';
    try { runId = localStorage.getItem(LAST_BUILD_RUN_KEY) || ''; } catch (_) {}
    if (!runId || !/^\d+$/.test(runId)) return;
    try {
      const { data } = await buildApi(`/api/build/${encodeURIComponent(runId)}`);
      if (data.status === 'completed') renderArtifacts(runId, data.artifacts || []);
    } catch (_) { /* Saved logs stay available when the local bridge is offline. */ }
  }
  function humanBuildProgress(data) {
    const job = (data.jobs || []).find(item => String(item.name || '').toLowerCase() === 'build') || (data.jobs || [])[0];
    const steps = job?.steps || [];
    const activeStep = steps.find(step => step.status === 'in_progress');
    const completed = name => steps.some(step => step.name === name && step.status === 'completed' && step.conclusion === 'success');
    if (data.status === 'queued' || job?.status === 'queued') return 'Current process: Waiting for GitHub hosted runner';
    if (data.status === 'completed') {
      const result = data.conclusion || job?.conclusion || 'completed';
      return result === 'success' ? 'Build complete · APK artifact ready' : result === 'cancelled' ? 'Build cancelled' : `Build failed · ${result}`;
    }
    if (activeStep) {
      const name = activeStep.name || '';
      return `Current process: ${name || 'GitHub Actions step'} · in progress`;
    }
    if (completed('Extract Project Workspace Zip')) return 'Project unzipped · Preparing APK build';
    if (completed('Build Android APK with Gradle')) return 'APK created · Uploading build artifact';
    return `Preparing GitHub Actions build · ${data.status || 'starting'}`;
  }
  function stopBuildTimers() {
    if (buildPollTimer) clearInterval(buildPollTimer);
    if (requestPollTimer) clearTimeout(requestPollTimer);
    buildPollTimer = null; requestPollTimer = null;
  }
  function finishCanceledBeforeStart(message = 'Build canceled before GitHub Actions started.') {
    stopBuildTimers();
    buildInProgress = false; cancelRequested = false; cancelRequestInFlight = false;
    if (buildSubmitController) { try { buildSubmitController.abort(); } catch (_) {} }
    buildSubmitController = null; activeBuildRunId = null;
    setBuildLoading(false); setRunButtonState(false); refreshBuildAvailability();
    reportBuildStage(message); bottomSubtitle.textContent = message;
    toastMessage(message);
  }
  async function pollBuildRequestStatus(requestId) {
    if (!buildInProgress || !cancelRequested || !requestId) return;
    try {
      const { data } = await buildApi(`/api/build/requests/${encodeURIComponent(requestId)}`);
      if (!buildInProgress || !cancelRequested || requestId !== activeBuildRequestId) return;
      if (data.state === 'started' && data.runId) {
        activeBuildRunId = String(data.runId);
        activeBuildServer = data.serverId || activeBuildServer || selectedBuildServer;
        try { localStorage.setItem(LAST_BUILD_RUN_KEY, String(data.runId)); localStorage.setItem(LAST_BUILD_SERVER_KEY, activeBuildServer); } catch (_) {}
        if (buildSubmitController) { try { buildSubmitController.abort(); } catch (_) {} buildSubmitController = null; }
        reportBuildStage(`GitHub Actions run #${data.runId} found · sending cancellation request…`);
        await sendBuildCancellation(activeBuildRunId);
        if (buildInProgress && buildPollTimer == null) {
          buildPollTimer = setInterval(() => { void pollBuild(activeBuildRunId); }, 2000);
          await pollBuild(activeBuildRunId);
        }
        return;
      }
      if (data.state === 'cancelled' || data.state === 'released') {
        finishCanceledBeforeStart(data.state === 'released' ? 'Build canceled before dispatch; the reserved daily quota or credit was restored.' : 'Build canceled before GitHub Actions started.');
        return;
      }
      bottomSubtitle.textContent = 'Stopping build… checking whether GitHub Actions has started';
    } catch (error) {
      bottomSubtitle.textContent = `Cancellation pending · build status temporarily unavailable (${error.message})`;
    }
    if (buildInProgress && cancelRequested) requestPollTimer = setTimeout(() => { void pollBuildRequestStatus(requestId); }, 2000);
  }
  async function cancelGitHubBuild() {
    if (!buildInProgress || cancelRequested) return;
    cancelRequested = true;
    cancellationRequestedForRequestId = activeBuildRequestId;
    setRunButtonState(true, true); // Update the button synchronously, before any network request.
    reportBuildStage('Stopping build… cancellation requested.');
    bottomSubtitle.textContent = 'Stopping build… asking the backend to cancel this specific build';
    if (!activeBuildRequestId) {
      cancelRequested = false; setRunButtonState(true, false);
      const msg = 'Cannot identify the active build request. Stop was not sent; retry the build after reloading.';
      reportBuildStage(msg); bottomSubtitle.textContent = msg; toastMessage(msg); return;
    }
    cancelRequestInFlight = true;
    try {
      const { data } = await buildApi(`/api/build/requests/${encodeURIComponent(activeBuildRequestId)}/cancel`, {
        method: 'POST', headers: { 'X-Build-Request-Id': activeBuildRequestId }
      });
      cancelRequestInFlight = false;
      if (data.runId) activeBuildRunId = String(data.runId);
      if (data.serverId) activeBuildServer = data.serverId;
      if (activeBuildRunId) {
        try { localStorage.setItem(LAST_BUILD_RUN_KEY, String(activeBuildRunId)); localStorage.setItem(LAST_BUILD_SERVER_KEY, activeBuildServer); } catch (_) {}
        bottomSubtitle.textContent = data.alreadyFinished ? 'GitHub run was already finishing · checking final state' : 'Stopping build… GitHub cancellation was requested';
        reportBuildStage(data.alreadyFinished ? 'GitHub run was already finishing; checking final status.' : 'Cancellation intent recorded and GitHub cancellation requested.');
        if (buildInProgress && buildPollTimer == null) {
          buildPollTimer = setInterval(() => { void pollBuild(activeBuildRunId); }, 2000);
          await pollBuild(activeBuildRunId);
        }
      } else {
        // The server has durably recorded the cancel intent, so it is now safe to abort
        // the pending browser upload/request. The backend checks this intent before dispatch.
        if (buildSubmitController) { try { buildSubmitController.abort(); } catch (_) {} }
        reportBuildStage('Cancellation intent saved · aborting the pending upload request and checking build status…');
        toastMessage('Stop requested. The backend will prevent dispatch if the workflow has not started.');
        void pollBuildRequestStatus(activeBuildRequestId);
      }
    } catch (error) {
      cancelRequested = false;
      setRunButtonState(true, false);
      reportBuildStage(`Could not request cancellation · ${error.message}`);
      bottomSubtitle.textContent = `Could not stop build · ${error.message}`;
      toastMessage(`Build cancellation failed: ${error.message}`);
    } finally { cancelRequestInFlight = false; }
  }
  async function sendBuildCancellation(runId) {
    if (!runId || cancelRequestInFlight) return;
    cancelRequestInFlight = true;
    setRunButtonState(true, true);
    try {
      const { data } = await buildApi(`/api/build/${encodeURIComponent(runId)}/cancel`, { method: 'POST' });
      bottomSubtitle.textContent = data.alreadyFinished
        ? `GitHub run already finished${data.conclusion ? ` (${data.conclusion})` : ''} · refreshing final status`
        : 'Stopping build… GitHub Actions accepted the cancellation request';
      reportBuildStage(data.alreadyFinished ? 'GitHub run was already finishing; refreshing its final status.' : 'Cancellation request accepted by GitHub Actions');
      toastMessage(data.alreadyFinished ? 'The build was already finishing; checking the final result.' : 'GitHub Actions accepted the cancellation request.');
    } catch (error) {
      if (error.status === 409) {
        bottomSubtitle.textContent = 'GitHub reports that the run may already be finishing · refreshing status';
        void pollBuild(runId);
      } else {
        bottomSubtitle.textContent = `Could not cancel build · ${error.message}`;
        reportBuildStage(`Build cancellation failed · ${error.message}`);
        toastMessage(`Build cancellation failed: ${error.message}`);
        cancelRequested = false;
        setRunButtonState(buildInProgress, false);
      }
    } finally { cancelRequestInFlight = false; }
  }
  async function pollBuild(runId) {
    if (String(activeBuildRunId) !== String(runId) || pollInFlight) return;
    pollInFlight = true;
    try {
      const { data } = await buildApi(`/api/build/${encodeURIComponent(runId)}`);
      const progress = humanBuildProgress(data);
      const stamp = new Date().toLocaleTimeString();
      bottomSubtitle.textContent = `${progress} · refreshed ${stamp} · updates every 5 seconds`;
      setBuildLoading(data.status !== 'completed');
      if (data.status && data.status !== lastReportedRunStatus) {
        lastReportedRunStatus = data.status;
        if (data.status === 'queued') reportBuildStage('ZIP upload completed · GitHub Actions build queued');
        else if (data.status === 'in_progress' && !(data.jobs || []).some(job => (job.steps || []).some(step => step.status === 'in_progress'))) reportBuildStage('Current process: GitHub Actions runner is initializing');
      }
      const buildJobForStages = (data.jobs || []).find(item => String(item.name || '').toLowerCase() === 'build') || (data.jobs || [])[0];
      for (const step of (buildJobForStages?.steps || [])) {
        const key = `${step.number}:${step.name}`;
        const state = `${step.status || 'unknown'}:${step.conclusion || ''}`;
        const previousState = lastReportedStepStates.get(key);
        if (state !== previousState) {
          lastReportedStepStates.set(key, state);
          if (step.status === 'in_progress') {
            // Show the exact GitHub Actions step currently running, not a generic
            // stage inferred by the browser. This is the authoritative process name.
            reportBuildStage(`Current process: ${step.name || `Step ${step.number}`} · running`);
          } else if (step.status === 'completed') {
            const outcome = step.conclusion === 'success' ? 'completed successfully' : (step.conclusion || 'failed');
            reportBuildStage(`Process ${step.name || `Step ${step.number}`} · ${outcome}`);
          }
        }
      }

      // The server returns logs for the GitHub job named "build" only.
      // Polling this endpoint every five seconds streams newly available lines.
      try {
        const buildJob = (data.jobs || []).find(item => String(item.name || '').toLowerCase() === 'build');
        if (buildJob?.id) {
          const logsResult = await buildApi(`/api/build/${encodeURIComponent(runId)}/logs?jobId=${encodeURIComponent(buildJob.id)}`);
          const logs = logsResult.data;
          if (logs.available && typeof logs.text === 'string') {
            appendNewBuildLogText(logs.text);
            if (data.status === 'completed') lastBuildLogsLoaded = true;
          } else if (!terminalLog && bottomTitle.textContent === 'Terminal') {
            // Keep the log pane informative while GitHub is preparing the runner
            // or has not published the build-step log archive yet. This message is
            // display-only and is never saved as a build log.
            bottomBody.textContent = data.status === 'completed'
              ? 'GitHub completed the run but has not published Gradle build-step logs yet. Retry in a moment or open GitHub Actions.'
              : 'Waiting for GitHub to publish Gradle build output… polling every 5 seconds.';
          }
        }
      } catch (_) {
        // A job can exist before GitHub publishes its first log archive; retry on the next poll.
      }

      if (data.status === 'completed') {
        if (completionHandledRunId !== String(runId)) {
          completionHandledRunId = String(runId);
          if (data.conclusion === 'cancelled') reportBuildStage('Build cancelled by user or GitHub Actions');
          else if (data.conclusion === 'success') reportBuildStage('Build finished successfully');
          else reportBuildStage(`Build finished with result: ${data.conclusion || 'unknown'}`);
          buildInProgress = false;
          cancelRequested = false;
          if (requestPollTimer) clearTimeout(requestPollTimer); requestPollTimer = null;
          buildSubmitController = null;
          setBuildLoading(false);
          setRunButtonState(false);
          refreshBuildAvailability();
          renderArtifacts(runId, data.artifacts || []);
          bottomSubtitle.textContent = `${progress} · final GitHub result: ${data.conclusion || 'unknown'}`;
          if (data.conclusion === 'success') toastMessage('GitHub Actions build succeeded.');
          else if (data.conclusion === 'cancelled') toastMessage('GitHub Actions build cancelled.');
          else toastMessage(`GitHub Actions build finished: ${data.conclusion || 'unknown'}.`);
        }
        if (lastBuildLogsLoaded || completedLogRetries >= 6) {
          if (!lastBuildLogsLoaded && completedLogRetries >= 6) {
            bottomSubtitle.textContent += ' · GitHub did not make build logs available';
          }
          clearInterval(buildPollTimer); buildPollTimer = null;
          activeBuildRunId = null;
        } else {
          completedLogRetries++;
        }
      }
    } catch (error) {
      // Keep the 5-second poll alive through temporary network/API hiccups.
      bottomSubtitle.textContent = `GitHub progress temporarily unavailable · retrying in 5 seconds (${error.message})`;
    } finally {
      pollInFlight = false;
    }
  }
  function createBuildRequestId() {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
  }
  async function startGitHubBuild(_requestedVariant = 'debug') {
    if (buildInProgress) {
      toastMessage('A GitHub Actions build is already running. Use the square Stop button to stop it.');
      return;
    }
    const currentUser = window.apkFirebase?.auth?.currentUser || window.apkFirebaseUser;
    if (!currentUser) {
      toastMessage('Please sign in to build an APK. Open the profile menu and choose Login / Account.');
      return;
    }
    if (window.apkAuthPairSyncReady !== true) {
      const syncError = String(window.apkAuthPairSyncError || '').trim();
      toastMessage(syncError ? `Account synchronization failed: ${syncError}` : 'Your account is still synchronizing. Open Account → Refresh account, then retry.');
      return;
    }
    const entitlement = window.apkBuildEntitlement;
    if (!entitlement || !entitlement.ready) {
      toastMessage(entitlement?.reason || 'Unable to verify your account. Please refresh account data and try again.');
      return;
    }
    if (!entitlement.canBuild) {
      toastMessage(entitlement.reason || 'Your daily build limit has been reached and no build credits remain.');
      return;
    }
    if (!workspaceEntries.size) { toastMessage('Import or create an Android project before building.'); return; }
    stopBuildTimers();
    activeBuildRunId = null;
    activeBuildRequestId = createBuildRequestId();
    cancellationRequestedForRequestId = '';
    activeBuildServer = selectedBuildServer || 'auto';
    try { localStorage.setItem(LAST_BUILD_REQUEST_KEY, activeBuildRequestId); localStorage.setItem(LAST_BUILD_SERVER_KEY, activeBuildServer); } catch (_) {}
    buildSubmitController = new AbortController();
    lastBuildSnapshot = '';
    lastReportedStepStates = new Map();
    lastReportedRunStatus = '';
    lastBuildLogsLoaded = false;
    lastBuildLogText = '';
    completedLogRetries = 0;
    completionHandledRunId = null;
    buildInProgress = true;
    setBuildLoading(true);
    cancelRequested = false;
    cancelRequestInFlight = false;
    pollInFlight = false;
    terminalLog = '';
    try { localStorage.removeItem(TERMINAL_LOG_KEY); localStorage.removeItem(LAST_BUILD_RUN_KEY); } catch (_) {}
    openBottom('Terminal', '', 'Checking the local build bridge and GitHub server configuration…');
    reportBuildStage('Checking local build bridge and GitHub server configuration…');
    setRunButtonState(true);
    const uploadStages = ['Packaging edited workspace ZIP', 'Uploading ZIP to GitHub', 'Waiting for GitHub Actions run'];
    let uploadStageIndex = 0;
    let uploadStageTimer = null;
    bottomSubtitle.textContent = 'Checking local build bridge and GitHub server configuration…';
    try {
      // Verify the local bridge and its root .env before creating/uploading a ZIP.
      const { data: health } = await buildApi('/api/health', {
        signal: AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined
      });
      if (!Array.isArray(health?.servers)) {
        throw new Error('The build bridge responded, but /api/health did not return its server configuration. Update the project files and restart npm start.');
      }
      const configuredServers = health.servers.filter(profile => profile && profile.configured);
      if (selectedBuildServer === 'auto' && !configuredServers.length) {
        throw new Error('No GitHub build server is configured in the local root .env. Add GITHUB_REPO_1 and GITHUB_TOKEN_1 (and optionally the Server 2 variables), then restart npm start. Do not add .env to the GitHub repository.');
      }
      if (selectedBuildServer !== 'auto') {
        const selectedProfile = health.servers.find(profile => profile.id === selectedBuildServer);
        if (!selectedProfile || !selectedProfile.configured) {
          const number = selectedBuildServer === 'server2' ? '2' : '1';
          throw new Error(`${selectedProfile?.name || `Server ${number}`} is not configured in the local root .env. Add GITHUB_REPO_${number} and GITHUB_TOKEN_${number}, then restart npm start. Do not add .env to the GitHub repository.`);
        }
      }
      reportBuildStage('Build requested · packaging edited workspace ZIP…');
      bottomSubtitle.textContent = uploadStages[uploadStageIndex];
      uploadStageTimer = setInterval(() => {
        if (!activeBuildRunId && buildInProgress) {
          uploadStageIndex = Math.min(uploadStageIndex + 1, uploadStages.length - 1);
          bottomSubtitle.textContent = uploadStages[uploadStageIndex];
        }
      }, 5000);
      const zipBlob = createZip([...workspaceEntries.entries()]);
      reportBuildStage(`Workspace ZIP packaged (${formatBytes(zipBlob.size)}) · uploading to GitHub…`);
      const form = new FormData();
      form.append('projectZip', zipBlob, `${(workspaceRoot || 'project').replace(/[^a-zA-Z0-9._-]/g, '_')}.zip`);
      const { data } = await buildApi('/api/build', { method: 'POST', body: form, signal: buildSubmitController.signal, headers: { 'X-Build-Server': selectedBuildServer || 'auto', 'X-Build-Request-Id': activeBuildRequestId } });
      if (uploadStageTimer) clearInterval(uploadStageTimer);
      uploadStageTimer = null;
      activeBuildRunId = String(data.runId);
      activeBuildServer = data.serverId || activeBuildServer || selectedBuildServer;
      try { localStorage.setItem(LAST_BUILD_RUN_KEY, String(data.runId)); localStorage.setItem(LAST_BUILD_SERVER_KEY, activeBuildServer); } catch (_) {}
      reportBuildStage(`ZIP upload completed · GitHub Actions run #${data.runId} started`);
      buildSubmitController = null;
      if (cancelRequested) await sendBuildCancellation(activeBuildRunId);
      buildPollTimer = setInterval(() => { void pollBuild(activeBuildRunId); }, 5000);
      await pollBuild(activeBuildRunId);
    } catch (error) {
      if (uploadStageTimer) clearInterval(uploadStageTimer);
      const cancellationWasRequested = cancelRequested || cancellationRequestedForRequestId === activeBuildRequestId;
      if (cancellationWasRequested && (error?.name === 'AbortError' || error?.status === 409 || error?.data?.cancelled)) {
        buildSubmitController = null;
        if (buildInProgress) {
          reportBuildStage('Upload request ended after cancellation was recorded · confirming whether GitHub Actions started…');
          void pollBuildRequestStatus(activeBuildRequestId);
        }
        return;
      }
      buildSubmitController = null;
      reportBuildStage(`Build could not start · ${error.message}`);
      buildInProgress = false;
      cancelRequested = false;
      setBuildLoading(false);
      setRunButtonState(false);
      refreshBuildAvailability();
      bottomSubtitle.textContent = `Build could not start · ${error.message}`;
      toastMessage(`Build could not start: ${error.message}`);
    }
  }

  window.addEventListener('apkcreator-entitlement-changed', refreshBuildAvailability);
  window.addEventListener('apkcreator-auth-changed', event => {
    refreshBuildAvailability();
    const signedIn = !!(event.detail && event.detail.user);
    if (!signedIn || buildInProgress) return;
    let savedRequest = '', savedRun = '', savedServer = '';
    try { savedRequest = localStorage.getItem(LAST_BUILD_REQUEST_KEY) || ''; savedRun = localStorage.getItem(LAST_BUILD_RUN_KEY) || ''; savedServer = localStorage.getItem(LAST_BUILD_SERVER_KEY) || ''; } catch (_) {}
    if (!savedRequest || !/^[A-Za-z0-9_-]{20,128}$/.test(savedRequest)) return;
    activeBuildRequestId = savedRequest;
    if (savedServer) activeBuildServer = savedServer;
    if (savedRun && /^\d+$/.test(savedRun)) {
      activeBuildRunId = savedRun;
      buildInProgress = true;
      cancelRequested = false;
      setRunButtonState(true, false);
      buildPollTimer = setInterval(() => { void pollBuild(activeBuildRunId); }, 5000);
      void pollBuild(activeBuildRunId);
    } else {
      void buildApi(`/api/build/requests/${encodeURIComponent(savedRequest)}`).then(({data}) => {
        if (data.state === 'started' && data.runId && !buildInProgress) {
          activeBuildRunId = String(data.runId); activeBuildServer = data.serverId || activeBuildServer;
          try { localStorage.setItem(LAST_BUILD_RUN_KEY, activeBuildRunId); localStorage.setItem(LAST_BUILD_SERVER_KEY, activeBuildServer); } catch (_) {}
          restoreLastBuildArtifacts();
        }
      }).catch(() => {});
    }
  });
  refreshBuildAvailability();
  const bottomResizer = $('#bottomResizer');
  let bottomSizing = false;
  bottomResizer.addEventListener('pointerdown', e => { bottomSizing=true; bottomResizer.classList.add('dragging'); bottomResizer.setPointerCapture(e.pointerId); });
  bottomResizer.addEventListener('pointermove', e => { if (!bottomSizing) return; const h=Math.max(115,Math.min(window.innerHeight*0.72,window.innerHeight-e.clientY-24)); document.documentElement.style.setProperty('--bottom-height',`${h}px`); });
  const stopBottomResize=()=>{bottomSizing=false;bottomResizer.classList.remove('dragging');};
  bottomResizer.addEventListener('pointerup',stopBottomResize); bottomResizer.addEventListener('pointercancel',stopBottomResize);
  bottomResizer.addEventListener('keydown',e=>{const h=parseInt(getComputedStyle(document.documentElement).getPropertyValue('--bottom-height'),10)||220;if(e.key==='ArrowUp'){document.documentElement.style.setProperty('--bottom-height',`${Math.min(window.innerHeight*.72,h+12)}px`);e.preventDefault();}if(e.key==='ArrowDown'){document.documentElement.style.setProperty('--bottom-height',`${Math.max(115,h-12)}px`);e.preventDefault();}});
  const panels = {
    project: ['Project', 'Project files are shown in the left tree.'],
    structure: ['Structure', 'Structure parsing is not implemented in this browser workspace.'],
    version: ['Version Control', 'Git operations need a connected repository backend.'],
    tools: ['Tool Windows', 'Choose Build or Terminal to use the connected build workflow.'],
    build: ['Build', 'Starts a remote Debug APK build using the selected GitHub Actions workflow.'],
    terminal: ['Terminal', ''],
    problems: ['Problems', 'Compiler diagnostics are available in the actual Gradle build logs.'],
    notifications: ['Notifications', 'There are no new workspace notifications.'],
    gradle: ['Gradle', 'Gradle tasks run remotely through the Build action.'],
    device: ['Device Manager', 'Device deployment is not connected to this browser workspace.'],
    services: ['Services', 'Service discovery is not connected to this browser workspace.'],
    chat: ['Chat', 'The chat tool window is not connected to a provider.']
  };
  initializeProjectExplorerVisibility();
  $$('.rail-button[data-panel]').forEach(button => button.addEventListener('click', () => {
    const key = button.dataset.panel;
    if (key === 'project') {
      const isVisible = !projectPaneEl?.classList.contains('is-hidden');
      setProjectExplorerVisible(!isVisible);
      $$('.rail-button[data-panel]').forEach(x => x.classList.toggle('selected', x.dataset.panel === 'project' && !isVisible));
      return;
    }
    $$('.rail-button[data-panel]').forEach(x => x.classList.toggle('selected', x === button));
    if (key === 'terminal') { openBottom('Terminal', '', 'GitHub Actions build-job logs · 5-second progress refresh'); return; }
    if (key === 'build') { startGitHubBuild('debug'); return; }
    const [title, message] = panels[key] || ['Tool Window', 'This tool is not connected.'];
    toastMessage(`${title}: ${message}`);
  }));

  async function createNewProject() {
    const name = (prompt('New Android project name:', 'MyAndroidApp') || '').trim();
    if (!name) return;
    if (workspaceEntries.size && !confirm(`Replace the current workspace with the new project “${name}”? Export your current project first if you need a backup.`)) return;
    const safeName = name.replace(/[^A-Za-z0-9 _-]/g, '').trim() || 'MyAndroidApp';
    let appId = safeName.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '') || 'myandroidapp';
    if (!/^[a-z]/.test(appId)) appId = `app.${appId}`;
    appId = appId.split('.').map(segment => /^[a-z]/.test(segment) ? segment : `app${segment}`).join('.');
    const packageName = `com.example.${appId}`;
    const packagePath = packageName.replace(/\./g, '/');
    const rootName = safeName.replace(/"/g, '').replace(/\\/g, '');
    const files = [
      ['settings.gradle.kts', `pluginManagement {\n    repositories { google(); mavenCentral(); gradlePluginPortal() }\n}\ndependencyResolutionManagement {\n    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)\n    repositories { google(); mavenCentral() }\n}\nrootProject.name = "${rootName}"\ninclude(":app")\n`],
      ['build.gradle.kts', `plugins {\n    id("com.android.application") version "8.6.1" apply false\n    id("org.jetbrains.kotlin.android") version "2.0.20" apply false\n}\n`],
      ['gradle.properties', 'org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8\nandroid.useAndroidX=true\nkotlin.code.style=official\nandroid.nonTransitiveRClass=true\n'],
      ['.gitignore', '.gradle/\n/local.properties\n/.idea/\n/build/\n/app/build/\n'],
      ['app/build.gradle.kts', `plugins {\n    id("com.android.application")\n    id("org.jetbrains.kotlin.android")\n}\n\nandroid {\n    namespace = "${packageName}"\n    compileSdk = 35\n    defaultConfig {\n        applicationId = "${packageName}"\n        minSdk = 23\n        targetSdk = 35\n        versionCode = 1\n        versionName = "1.0"\n    }\n}\n`],
      ['app/src/main/AndroidManifest.xml', `<?xml version="1.0" encoding="utf-8"?>\n<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n    <application android:allowBackup="true" android:label="${safeName}" android:supportsRtl="true" android:theme="@style/AppTheme">\n        <activity android:name=".MainActivity" android:exported="true">\n            <intent-filter>\n                <action android:name="android.intent.action.MAIN" />\n                <category android:name="android.intent.category.LAUNCHER" />\n            </intent-filter>\n        </activity>\n    </application>\n</manifest>\n`],
      [`app/src/main/java/${packagePath}/MainActivity.kt`, `package ${packageName}\n\nimport android.app.Activity\nimport android.os.Bundle\nimport android.view.Gravity\nimport android.widget.TextView\n\nclass MainActivity : Activity() {\n    override fun onCreate(savedInstanceState: Bundle?) {\n        super.onCreate(savedInstanceState)\n        val message = TextView(this).apply {\n            text = "Hello from ${safeName.replace(/"/g, '\\"')}"\n            textSize = 22f\n            gravity = Gravity.CENTER\n        }\n        setContentView(message)\n    }\n}\n`],
      ['app/src/main/res/values/styles.xml', `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <style name="AppTheme" parent="android:style/Theme.Material.Light.NoActionBar" />\n</resources>\n`],
      ['app/src/main/res/values/strings.xml', `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string name="app_name">${safeName}</string>\n</resources>\n`]
    ];
    workspaceEntries = new Map(files.map(([path, content]) => [path, { bytes: new TextEncoder().encode(content), text: true }]));
    workspaceRoot = safeName;
    openFiles = [`app/src/main/java/${packagePath}/MainActivity.kt`, 'app/build.gradle.kts', 'settings.gradle.kts'];
    activeFile = openFiles[0];
    setProjectExplorerVisible(true);
    activateWorkspace(openFiles, activeFile);
    await persistWorkspace();
    await captureHistory('Created new Android project');
    toastMessage(`Created Android project “${safeName}”. It is ready for a remote Debug APK build.`);
  }

  let activeMenuAnchor = null;
  function showMenu(anchor, items) {
    settingsMenu.classList.add('hidden');
    activeMenuAnchor = anchor;
    genericMenu.innerHTML = items.map((item, index) => {
      if (item && item.divider) return '<div class="generic-menu-divider" role="separator"></div>';
      const [label, iconId] = item;
      const current = item.current ? ' aria-current="true"' : '';
      const disabled = item.disabled ? ' disabled aria-disabled="true"' : '';
      const meta = item.meta ? `<small class="menu-meta">${escape(item.meta)}</small>` : '';
      return `<button type="button" class="generic-menu-item" data-menu-index="${index}"${current}${disabled}>${icon(iconId)}<span>${escape(label)}</span>${meta}</button>`;
    }).join('');
    genericMenu.classList.remove('hidden');
    // This menu is position:fixed so getBoundingClientRect coordinates remain correct
    // even though the menu element lives at the end of the IDE DOM.
    const rect = anchor.getBoundingClientRect();
    genericMenu.style.width = `${Math.min(300, Math.max(160, window.innerWidth - 16))}px`;
    genericMenu.style.left = '8px';
    genericMenu.style.top = '8px';
    genericMenu.style.right = 'auto';
    const menuRect = genericMenu.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuRect.width - 8));
    const below = rect.bottom + 4;
    const top = below + menuRect.height <= window.innerHeight - 8 ? below : Math.max(8, rect.top - menuRect.height - 4);
    genericMenu.style.left = `${left}px`;
    genericMenu.style.top = `${top}px`;
    $$('.generic-menu-item[data-menu-index]', genericMenu).forEach(button => button.addEventListener('click', () => {
      const item = items[Number(button.dataset.menuIndex)];
      if (!item || item.disabled) return;
      genericMenu.classList.add('hidden');
      if (typeof item[2] === 'function') item[2]();
    }));
  }

  function recentMenuItems(includeCurrent = true) {
    const recent = getRecentProjects();
    const names = includeCurrent ? recent : recent.filter(name => name.toLowerCase() !== String(workspaceRoot).toLowerCase());
    if (!names.length) return [['No recent projects yet', 'i-window', () => toastMessage('Open or create a project to populate Recent Projects.')]];
    return names.map(name => [
      `${name.toLowerCase() === String(workspaceRoot).toLowerCase() ? '✓ ' : ''}${name}`,
      'i-folder',
      () => switchToRecentProject(name)
    ]);
  }
  function openRecentProjectsMenu(anchor) {
    const recent = getRecentProjects();
    showMenu(anchor, recent.length ? recent.map(name => [
      `${name.toLowerCase() === String(workspaceRoot).toLowerCase() ? '✓ ' : ''}${name}`,
      'i-folder',
      () => switchToRecentProject(name)
    ]) : [['No recent projects yet', 'i-window', () => toastMessage('Open or create a project to populate Recent Projects.')]]);
  }

  // The project chip lists the current project first, then a divider, then recent projects.
  $('#projectChip').addEventListener('click', e => {
    const items = [
      [`${workspaceRoot} · Current project`, 'i-folder', () => toastMessage(`Current project: ${workspaceRoot}`)],
      { divider: true },
      ...recentMenuItems(false)
    ];
    showMenu(e.currentTarget, items);
  });
  $('#branchChip').addEventListener('click',e=>showMenu(e.currentTarget,[
    ['main — current branch','i-branch',()=>toastMessage('Branch main selected.')],
    ['New branch…','i-branch',()=>toastMessage('Git branch creation needs a repository backend.')],
    ['Commit…','i-check',()=>toastMessage('Git commits are not available in this static front-end.')]
  ]));

  const serverChipLabel = $('#serverChipLabel');
  const serverDisplayNames = { server1: 'Server 1', server2: 'Server 2' };
  let serverCache = null;
  let serverApiUnavailable = false;
  function serverChoiceLabel(id, name) { return id === 'auto' ? 'Auto server' : name || serverDisplayNames[id] || (id === 'server1' ? 'Server 1' : 'Server 2'); }
  function updateServerChip(label) {
    if (!serverChipLabel) return;
    serverChipLabel.textContent = label || (selectedBuildServer === 'auto' ? 'Auto server' : serverChoiceLabel(selectedBuildServer, serverDisplayNames[selectedBuildServer]));
  }
  function applyServerData(data) {
    if (!Array.isArray(data?.servers)) throw new Error('The build bridge returned an invalid server list.');
    serverCache = data.servers;
    for (const profile of serverCache) if (['server1', 'server2'].includes(profile.id) && profile.name) serverDisplayNames[profile.id] = profile.name;
    updateServerChip();
  }
  function selectBuildServer(server) {
    selectedBuildServer = server.id;
    try { localStorage.setItem(BUILD_SERVER_KEY, selectedBuildServer); } catch (_) {}
    updateServerChip(server.id === 'auto' ? 'Auto server' : server.name);
    genericMenu.classList.add('hidden');
    if (server.id !== 'auto' && server.configured === false) {
      toastMessage(`${server.name} selected, but it is not configured. Add GITHUB_SERVER_${server.id === 'server2' ? '2_NAME, GITHUB_REPO_2 and GITHUB_TOKEN_2' : '1_NAME, GITHUB_REPO_1 and GITHUB_TOKEN_1'} to the project-root .env, then restart npm start.`);
    } else {
      toastMessage(server.id === 'auto' ? 'Automatic server switching selected. Each new build uses the next configured server.' : `${server.name} selected for the next build.`);
    }
  }
  function serverMenuItems(profiles) {
    const byId = new Map((Array.isArray(profiles) ? profiles : []).map(profile => [profile.id, profile]));
    const hasLiveProfiles = Array.isArray(profiles);
    const servers = [
      { id: 'server1', name: serverDisplayNames.server1 || 'Server 1', configured: hasLiveProfiles ? false : null },
      { id: 'server2', name: serverDisplayNames.server2 || 'Server 2', configured: hasLiveProfiles ? false : null }
    ].map(profile => ({ ...profile, ...(byId.get(profile.id) || {}) }));
    return [
      [ `${selectedBuildServer === 'auto' ? '✓ ' : ''}Auto server`, 'i-sync', () => selectBuildServer({ id: 'auto', name: 'Auto server', configured: true }) ],
      { divider: true },
      ...servers.map(server => [
        `${server.id === selectedBuildServer ? '✓ ' : ''}${server.name}${server.configured === false ? ' · not configured' : server.configured === null ? (serverApiUnavailable ? ' · status unavailable' : ' · checking…') : ''}`,
        'i-server',
        () => selectBuildServer(server)
      ])
    ];
  }
  updateServerChip();
  $('#serverChip').addEventListener('click', async e => {
    const anchor = e.currentTarget;
    // Show a menu immediately. The old implementation awaited the server API before
    // rendering anything, so a slow/failed request made the selector look unclickable.
    showMenu(anchor, serverMenuItems(serverCache));
    try {
      const { data } = await buildApi('/api/servers', { signal: AbortSignal.timeout ? AbortSignal.timeout(2500) : undefined });
      applyServerData(data);
      serverApiUnavailable = false;
      if (!genericMenu.classList.contains('hidden') && activeMenuAnchor === anchor) showMenu(anchor, serverMenuItems(serverCache));
    } catch (error) {
      // Keep the options visible even if the bridge is momentarily offline.
      serverApiUnavailable = true;
      if (!genericMenu.classList.contains('hidden') && activeMenuAnchor === anchor) showMenu(anchor, serverMenuItems(serverCache));
      toastMessage(`Showing server slots; live configuration unavailable: ${error.message}`);
    }
  });
  $('#runConfig').addEventListener('click',e=>showMenu(e.currentTarget,[
    ['app','i-android',()=>toastMessage('Run configuration app selected.')],
    ['Edit configurations…','i-settings',()=>toastMessage('Run configuration needs a real execution backend.')]
  ]));
  $('#topMoreButton').addEventListener('click',e=>showMenu(e.currentTarget,[
    ['Import ZIP…','i-folder',()=>$('#zipImportInput').click()],
    ['Open bundled Support Admin.zip','i-folder',openBundledZip],
    ['Export current project ZIP…','i-file',exportWorkspace],
    ['Open Terminal','i-terminal',()=>openBottom('Terminal',panels.terminal[1])],
    ['Build Debug APK','i-hammer',startGitHubBuild],
    ['Open GitHub Actions runs','i-branch',()=>window.open(ACTIONS_URL,'_blank','noopener')],
    ['Problems','i-warning',()=>toastMessage(panels.problems[1])]
  ]));
  $('#projectViewToggle')?.addEventListener('click',e=>showMenu(e.currentTarget,[
    ['Android','i-android',()=>{
      currentViewMode = 'android';
      const label = $('#viewToggleLabel'); if (label) label.textContent = 'Android';
      renderProjectTree();
      toastMessage('Switched to Android View.');
    }],
    ['Project Files','i-folder',()=>{
      currentViewMode = 'project_files';
      const label = $('#viewToggleLabel'); if (label) label.textContent = 'Project Files';
      renderProjectTree();
      toastMessage('Switched to Project Files View.');
    }],
    ['Packages','i-code',()=>{
      currentViewMode = 'packages';
      const label = $('#viewToggleLabel'); if (label) label.textContent = 'Packages';
      renderProjectTree();
      toastMessage('Switched to Packages View.');
    }]
  ]));
  $('#syncButton').addEventListener('click', () => { window.location.reload(); });
  $('#runButton').addEventListener('click', () => buildInProgress ? cancelGitHubBuild() : startGitHubBuild('debug'));
  $('#avatarButton').addEventListener('click',e=>showMenu(e.currentTarget,[
    ['Login / Account','i-person',()=>window.openFirebaseAccountPanel ? window.openFirebaseAccountPanel() : toastMessage('Account panel is still loading. Try again.')],
    ['Premium Website','i-android',()=>{ const opened=window.open('https://mayuresh-300.github.io/online-premium-website-for-app/','_blank','noopener,noreferrer'); if(!opened) toastMessage('Popup blocked. Allow popups to open the Premium Website.'); }],
    ['Settings','i-settings',openSettings]
  ]));
  function openSettings(){ genericMenu.classList.add('hidden'); const opening = settingsMenu.classList.contains('hidden'); settingsMenu.classList.toggle('hidden'); if (opening) { settingsMenu.style.top='auto'; settingsMenu.style.right='auto'; settingsMenu.style.left='44px'; settingsMenu.style.bottom='30px'; } }
  $('#settingsButton').addEventListener('click',openSettings);
  const themeSelect = $('#themeSelect');
  const fontSizeRange = $('#fontSizeRange');
  const fontSizeValue = $('#fontSizeValue');
  function applyTheme(choice, announce = false) {
    const valid = ['system', 'dark', 'high-contrast', 'light'].includes(choice) ? choice : 'system';
    try { localStorage.setItem(THEME_KEY, valid); } catch (_) {}
    const systemLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
    const resolved = valid === 'system' ? (systemLight ? 'light' : 'dark') : valid;
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themeChoice = valid;
    document.documentElement.style.colorScheme = resolved === 'light' ? 'light' : 'dark';
    if (themeSelect) themeSelect.value = valid;
    if (announce) toastMessage(`Theme changed to ${valid === 'system' ? 'Browser theme' : valid === 'high-contrast' ? 'High contrast dark' : valid}.`);
  }
  let savedTheme = 'system';
  try { savedTheme = localStorage.getItem(THEME_KEY) || 'system'; } catch (_) {}
  applyTheme(savedTheme);
  themeSelect?.addEventListener('change', event => applyTheme(event.target.value, true));
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => {
    let choice = 'system'; try { choice = localStorage.getItem(THEME_KEY) || 'system'; } catch (_) {}
    if (choice === 'system') applyTheme('system');
  });
  let savedFontSize = 12;
  try { savedFontSize = Number(localStorage.getItem(FONT_SIZE_KEY)) || 12; } catch (_) {}
  savedFontSize = Math.max(10, Math.min(20, savedFontSize));
  function applyFontSize(value, announce = false) {
    const size = Math.max(10, Math.min(20, Number(value) || 12));
    document.documentElement.style.setProperty('--editor-font-size', `${size}px`);
    if (fontSizeRange) fontSizeRange.value = String(size);
    if (fontSizeValue) fontSizeValue.textContent = `${size} px`;
    try { localStorage.setItem(FONT_SIZE_KEY, String(size)); } catch (_) {}
    if (announce) toastMessage(`Editor and terminal font size: ${size} px.`);
  }
  applyFontSize(savedFontSize);
  fontSizeRange?.addEventListener('input', event => applyFontSize(event.target.value));
  fontSizeRange?.addEventListener('change', () => toastMessage(`Font size set to ${fontSizeRange.value} px.`));
  const fullscreenToggle = $('#fullscreenToggle');
  const fullscreenButton = $('#fullscreenButton');
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      else throw new Error('Fullscreen API is not supported by this browser.');
    } catch (error) { toastMessage(`Fullscreen unavailable: ${error.message}`); }
    updateFullscreenLabel();
  }
  function updateFullscreenLabel() {
    const label = document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen';
    if (fullscreenToggle) fullscreenToggle.textContent = label;
    if (fullscreenButton) { fullscreenButton.title = label; fullscreenButton.setAttribute('aria-label', label); }
  }
  fullscreenToggle?.addEventListener('click', toggleFullscreen);
  fullscreenButton?.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', updateFullscreenLabel);
  $('#compactToggle').addEventListener('change', e => {
    win.classList.toggle('compact-off', !e.target.checked);
    try { localStorage.setItem('apkweb.compact-tree.v1', e.target.checked ? '1' : '0'); } catch (_) {}
    toastMessage(e.target.checked ? 'Compact project-tree rows enabled.' : 'Roomier project-tree rows enabled.');
  });
  $('#minimapToggle').addEventListener('change', e => {
    win.classList.toggle('minimap-on', e.target.checked);
    try { localStorage.setItem('apkweb.minimap.v1', e.target.checked ? '1' : '0'); } catch (_) {}
    toastMessage(e.target.checked ? 'Editor overview strip enabled.' : 'Editor overview strip hidden.');
  });
  try {
    const compact = localStorage.getItem('apkweb.compact-tree.v1');
    if (compact !== null) { $('#compactToggle').checked = compact === '1'; win.classList.toggle('compact-off', compact !== '1'); }
    const minimap = localStorage.getItem('apkweb.minimap.v1') === '1';
    $('#minimapToggle').checked = minimap; win.classList.toggle('minimap-on', minimap);
  } catch (_) {}
  $('#menuButton')?.addEventListener('click', event => showMenu(event.currentTarget, [
    ['New Project…', 'i-file', createNewProject],
    ['Open Project…', 'i-folder', () => $('#zipImportInput').click()],
    ['Recent Projects', 'i-window', () => openRecentProjectsMenu($('#menuButton'))],
    { divider: true },
    ['Export Workspace ZIP…', 'i-file', exportWorkspace],
    ['Settings', 'i-settings', openSettings],
    ['Local History', 'i-window', openLocalHistory]
  ]));

  const actions=['Build project','Run app','Debug app','Sync Gradle','Settings','Project tool window','Terminal','Problems','Gradle tool window','Import ZIP','Export ZIP','GitHub Actions'];
  function matching(query){const q=query.toLowerCase();return [...fileNames.filter(x=>x.toLowerCase().includes(q)).map(name=>({name,type:'file'})),...actions.filter(x=>x.toLowerCase().includes(q)).map(name=>({name,type:'action'}))].slice(0,16);}
  function renderSearch(){
    const q=searchInput.value.trim();
    if(!q){searchResults.innerHTML='<div class="empty-result">Type a filename or action to search this demo interface.</div>';return;}
    const result=matching(q);
    if(!result.length){searchResults.innerHTML='<div class="empty-result">No matches in this UI preview.</div>';return;}
    searchResults.innerHTML=result.map((x,i)=>`<div class="search-result${i===searchIndex?' active':''}" data-type="${x.type}" data-name="${escape(x.name)}">${icon(x.type==='file'?'i-file':'i-settings')}<span>${escape(x.name)}</span><small>${x.type==='file'?'File':'Action'}</small></div>`).join('');
    $$('.search-result',searchResults).forEach(row=>row.addEventListener('click',()=>runSearchResult(row.dataset.type,row.dataset.name)));
  }
  function runSearchResult(type,name){searchOverlay.classList.add('hidden');if(type==='file'){openFile(name);return;}if(name==='Import ZIP')$('#zipImportInput').click();else if(name==='Export ZIP')exportWorkspace();else if(name==='Build project')startGitHubBuild();else if(name==='Run app')startGitHubBuild();else if(name==='Debug app')startGitHubBuild();else if(name==='Sync Gradle')toastMessage('Gradle sync is not connected.');else if(name==='Settings')openSettings();else if(name==='Terminal')openBottom('Terminal',panels.terminal[1]);else if(name==='Problems')toastMessage(panels.problems[1]);else if(name==='Gradle tool window')toastMessage(panels.gradle[1]);else if(name==='GitHub Actions')window.open(ACTIONS_URL,'_blank','noopener');else toastMessage('No action is connected for that result.');}
  function openSearch(){settingsMenu.classList.add('hidden');genericMenu.classList.add('hidden');searchOverlay.classList.remove('hidden');searchInput.value='';searchIndex=0;renderSearch();setTimeout(()=>searchInput.focus(),0);}
  $('#searchButton').addEventListener('click',openSearch);
  $('#railSearchButton')?.addEventListener('click', openSearch);
  $('#closeSearch').addEventListener('click',()=>searchOverlay.classList.add('hidden'));
  searchInput.addEventListener('input',()=>{searchIndex=0;renderSearch();});
  searchInput.addEventListener('keydown',e=>{const rows=$$('.search-result',searchResults);if(e.key==='ArrowDown'){e.preventDefault();searchIndex=Math.min(rows.length-1,searchIndex+1);renderSearch();}if(e.key==='ArrowUp'){e.preventDefault();searchIndex=Math.max(0,searchIndex-1);renderSearch();}if(e.key==='Enter'&&rows[searchIndex])runSearchResult(rows[searchIndex].dataset.type,rows[searchIndex].dataset.name);if(e.key==='Escape')searchOverlay.classList.add('hidden');});
  searchOverlay.addEventListener('click',e=>{if(e.target===searchOverlay)searchOverlay.classList.add('hidden');});
  document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='p'){e.preventDefault();openSearch();}if(e.key==='Escape'){settingsMenu.classList.add('hidden');genericMenu.classList.add('hidden');searchOverlay.classList.add('hidden');}});
  document.addEventListener('click', e => {
    if (!settingsMenu.contains(e.target) && !e.target.closest('#settingsButton') && !e.target.closest('.avatar-button') && !e.target.closest('#genericPopover')) settingsMenu.classList.add('hidden');
    if (!genericMenu.contains(e.target) && !e.target.closest('button')) genericMenu.classList.add('hidden');
  });
  const resizer=$('#paneResizer');let resizing=false;
  resizer.addEventListener('pointerdown',e=>{resizing=true;resizer.classList.add('dragging');resizer.setPointerCapture(e.pointerId);});
  resizer.addEventListener('pointermove',e=>{if(!resizing)return;const rail=$('.left-rail').getBoundingClientRect();const width=Math.max(175,Math.min(430,e.clientX-rail.right));document.documentElement.style.setProperty('--panel-width',`${width}px`);});
  const stopResize=()=>{resizing=false;resizer.classList.remove('dragging');};resizer.addEventListener('pointerup',stopResize);resizer.addEventListener('pointercancel',stopResize);
  resizer.addEventListener('keydown',e=>{const current=parseInt(getComputedStyle(document.documentElement).getPropertyValue('--panel-width'),10)||265;if(e.key==='ArrowLeft'){document.documentElement.style.setProperty('--panel-width',`${Math.max(175,current-10)}px`);e.preventDefault();}if(e.key==='ArrowRight'){document.documentElement.style.setProperty('--panel-width',`${Math.min(430,current+10)}px`);e.preventDefault();}});
  (async()=>{const restored = await loadPersistedWorkspace();if(!restored) await openBundledZip();if(workspaceEntries.size) await captureHistory('Workspace opened');})();
  renderCode(activeFile);
})();
