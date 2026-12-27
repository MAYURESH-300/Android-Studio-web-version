/* Shared Firebase account panel and cross-origin authentication handoff for APK Creator Web. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  // Fail closed until any persisted cross-origin session has been reconciled.
  window.apkAuthPairSyncReady = false;
  window.apkAuthPairSyncError = '';
  const PREMIUM_URL = 'https://mayuresh-300.github.io/online-premium-website-for-app/';
  const PRO_API_BASE = (document.querySelector('meta[name="apk-creator-pro-api"]')?.content || 'https://online-premium-website-for-app.onrender.com').trim().replace(/\/$/, '');
  const firebaseConfig = {
    apiKey: 'AIzaSyAbvwg6v6my1yuBlHerehZ0Lc1TC26HQ3k',
    authDomain: 'login-page-ea453.firebaseapp.com',
    databaseURL: 'https://login-page-ea453-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'login-page-ea453',
    storageBucket: 'login-page-ea453.firebasestorage.app',
    messagingSenderId: '1006256283474',
    appId: '1:1006256283474:web:f8075b3b309006a997e48b',
    measurementId: 'G-JR643CKXL0'
  };
  const params = new URLSearchParams(location.search);
  const bridgeNonce = params.get('apkAuthBridgeNonce') || '';
  const bridgeTargetOrigin = params.get('apkAuthBridgeTarget') || '';
  const pendingBridge = params.get('apkAuthBridge') === '1' && /^[a-f0-9]{64}$/i.test(bridgeNonce) && bridgeTargetOrigin;
  const bridgeSyncId = params.get('apkAuthBridgeSyncId') || '';
  const BROWSER_SYNC_ID_KEY = 'apkcreator.browser-sync-id.v1';
  const BRIDGE_WINDOW_NAME = 'apkCreatorProAuthBridge';
  const AUTO_SYNC_INTERVAL_MS = 20000;

  function validSyncId(value) { return /^[a-f0-9]{64}$/i.test(String(value || '')); }
  function saveBrowserSyncId(value) {
    if (!validSyncId(value)) return false;
    try { localStorage.setItem(BROWSER_SYNC_ID_KEY, value.toLowerCase()); return true; } catch (_) { return false; }
  }
  function getBrowserSyncId() {
    try {
      const existing = localStorage.getItem(BROWSER_SYNC_ID_KEY) || '';
      if (validSyncId(existing)) return existing.toLowerCase();
      const bytes = new Uint8Array(32); crypto.getRandomValues(bytes);
      const created = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(BROWSER_SYNC_ID_KEY, created);
      return created;
    } catch (_) {
      const bytes = new Uint8Array(32); crypto.getRandomValues(bytes);
      return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    }
  }
  if (pendingBridge && window.opener && validSyncId(bridgeSyncId)) saveBrowserSyncId(bridgeSyncId);
  let auth = null, db = null, user = null;
  let listeners = [], sessionRef = null, signalRef = null;
  let policy = null, statusError = null, subscription = null, credits = null;
  let subscriptionError = null, creditsError = null, dailyUsageError = null;
  let loadGeneration = 0, refreshInFlight = false, refreshQueued = false, bridgeFinished = false;
  let authStateGeneration = 0;
  let pairReconcilePromise = null, pairReconcileUid = '';
  let dayKey = utcDayKey();
  let lastSignalRevision = '';

  function utcDayKey(time = Date.now()) { return new Date(time).toISOString().slice(0, 10); }
  function setMessage(message, error = false) {
    const el = $('accountMessage'); if (!el) return;
    el.textContent = message;
    el.classList.toggle('is-error', !!error);
  }
  function hidePanel() { $('accountOverlay')?.classList.add('hidden'); }
  function currentUserToken() { return user && typeof user.getIdToken === 'function' ? user.getIdToken() : Promise.reject(new Error('Sign in with Google first.')); }
  async function proApi(path, options = {}) {
    if (!PRO_API_BASE) throw new Error('APK Creator Pro backend URL is not configured.');
    const headers = new Headers(options.headers || {});
    if (options.auth !== false) headers.set('Authorization', `Bearer ${await currentUserToken()}`);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const fetchOptions = { ...options };
    delete fetchOptions.auth;
    let response;
    try {
      response = await fetch(`${PRO_API_BASE}${path}`, { ...fetchOptions, headers, cache: 'no-store', signal: controller.signal });
    } catch (error) {
      const apiHost = (() => { try { return new URL(PRO_API_BASE).host; } catch (_) { return 'the configured account API'; } })();
      if (error && error.name === 'AbortError') throw new Error(`Account service request timed out after 8 seconds (${apiHost}${path}). Check whether the backend is awake and reachable.`);
      throw new Error(`Could not reach the account service (${apiHost}${path}). This is usually a backend availability, API URL, DNS, or CORS allowlist problem. Browser details: ${error && error.message ? error.message : 'Network request failed'}.`);
    } finally { clearTimeout(timeout); }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || `APK Creator Pro API returned HTTP ${response.status}.`);
    return data;
  }
  function setEntitlement(next) {
    window.apkBuildEntitlement = next;
    window.dispatchEvent(new CustomEvent('apkcreator-entitlement-changed', { detail: next }));
  }
  function accountReady() {
    return !!user && !!policy && !statusError;
  }
  function render() {
    const signedIn = !!user;
    const name = signedIn ? (user.displayName || user.email || 'Google account') : 'Guest';
    $('accountDisplayName').textContent = name;
    $('accountEmail').textContent = signedIn ? (user.email || 'Google account') : 'Not signed in';
    $('accountAvatar').textContent = signedIn && user.photoURL ? '' : (signedIn ? (name.trim()[0] || 'G').toUpperCase() : 'G');
    $('accountAvatar').style.backgroundImage = signedIn && user.photoURL ? `url("${String(user.photoURL).replace(/["\\]/g, '')}")` : 'none';
    $('accountStatusPill').textContent = signedIn ? 'Signed in' : 'Signed out';
    $('accountStatusPill').classList.toggle('is-signed-in', signedIn);
    $('accountSignInButton').classList.toggle('hidden', signedIn);
    $('accountSignOutButton').classList.toggle('hidden', !signedIn);
    $('accountRefreshButton').disabled = !signedIn;
    if (!signedIn) {
      $('accountPlan').textContent = 'Sign in required';
      $('accountPlanDetail').textContent = 'No authenticated account';
      $('accountCredits').textContent = '—';
      $('accountDailyLimit').textContent = '—';
      $('accountExpiry').textContent = 'Sign in to read your quota';
      setEntitlement({ ready: false, canBuild: false, reason: 'Please sign in to build an APK.', uid: null });
      return;
    }
    if (!accountReady()) {
      $('accountPlan').textContent = statusError ? 'Unavailable' : 'Loading…';
      $('accountPlanDetail').textContent = statusError ? 'Could not verify account entitlements' : 'Verifying subscription and quota';
      $('accountCredits').textContent = creditsError ? 'Unavailable' : credits == null ? 'Loading…' : String(credits);
      $('accountDailyLimit').textContent = '—';
      $('accountExpiry').textContent = statusError ? 'Backend verification failed' : 'Waiting for account data';
      const reason = statusError ? `Unable to verify your account: ${statusError}` : 'Unable to verify your account. Please try again.';
      setEntitlement({ ready: false, canBuild: false, reason, uid: user.uid });
      return;
    }
    const a = policy;
    $('accountPlan').textContent = String(a.plan || 'Free tier');
    $('accountPlanDetail').textContent = a.subscriptionActive ? 'Active subscription' : 'Free-tier entitlement';
    $('accountCredits').textContent = String(Math.max(0, Number(a.credits) || 0));
    $('accountDailyLimit').textContent = `${Math.max(0, Number(a.dailyLimit) || 0)}/day · ${Math.max(0, Number(a.dailyRemaining) || 0)} left`;
    const usageText = `${Math.max(0, Number(a.dailyUsed) || 0)} builds used today`;
    $('accountPlanDetail').textContent = a.subscriptionActive ? `Active subscription · ${usageText}` : `Free-tier entitlement · ${usageText}`;
    $('accountExpiry').textContent = a.subscriptionExpiresAt ? `Expires ${new Date(Number(a.subscriptionExpiresAt)).toLocaleDateString()}` : `${Math.max(0, Number(a.dailyRemaining) || 0)} daily builds remain`;
    const canBuild = Number(a.dailyRemaining) > 0 || Number(a.credits) > 0;
    setEntitlement({ ready: true, canBuild, reason: canBuild ? '' : 'Your daily build limit has been reached and no build credits remain.', uid: user.uid, ...a });
  }
  function stopListeners() {
    for (const item of listeners) { try { item.ref.off('value', item.callback); } catch (_) {} }
    listeners = [];
    if (sessionRef) { try { sessionRef.off('value', sessionRef._apkSessionCallback); } catch (_) {} }
    sessionRef = null;
  }
  function publishSession(action, currentUser) {
    return proApi('/api/auth/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, syncId: getBrowserSyncId() }) });
  }
  async function requestPairedSession() {
    const nonce = makeNonce();
    const result = await proApi('/api/auth/bridge-session', {
      method: 'POST', auth: false, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId: getBrowserSyncId(), nonce, targetOrigin: location.origin })
    });
    if (result.nonce !== nonce || result.targetOrigin !== location.origin) throw new Error('The cross-site session response did not match this browser request.');
    return result;
  }
  async function reconcileAuthenticatedSession(currentUser) {
    if (!currentUser || !auth) return;
    if (pairReconcilePromise && pairReconcileUid === currentUser.uid) return pairReconcilePromise;
    pairReconcileUid = currentUser.uid;
    pairReconcilePromise = (async () => {
      const signedInAt = Date.parse(currentUser.metadata?.lastSignInTime || '') || 0;
      const pair = await requestPairedSession();
      if (!auth.currentUser || auth.currentUser.uid !== currentUser.uid || !user || user.uid !== currentUser.uid) return;
      if (pair.exists) {
        const updatedAt = Number(pair.updatedAt) || 0;
        if (pair.active === false && updatedAt > signedInAt) {
          await auth.signOut();
          return;
        }
        if (pair.active === true && pair.uid && String(pair.uid) !== currentUser.uid) {
          if (updatedAt > signedInAt) {
            if (typeof pair.customToken !== 'string') throw new Error('The paired browser is signed in as another account but the server did not return a valid handoff token.');
            const result = await auth.signInWithCustomToken(pair.customToken);
            if (!result.user || result.user.uid !== String(pair.uid)) {
              await auth.signOut();
              throw new Error('The paired account UID did not match the signed Firebase token.');
            }
            return;
          }
          await publishSession('login', currentUser);
          return;
        }
        if (pair.active === true && String(pair.uid || '') === currentUser.uid) return;
      }
      // Migrate safely from the older per-user session marker used before the shared bridge map.
      const legacySnapshot = await db.ref(`users/${currentUser.uid}/authSessions/${getBrowserSyncId()}`).once('value');
      const legacy = legacySnapshot.val();
      if (legacy && legacy.active === false && Number(legacy.updatedAt || 0) > signedInAt) {
        await auth.signOut();
        return;
      }
      await publishSession('login', currentUser);
    })().finally(() => {
      if (pairReconcileUid === currentUser.uid) { pairReconcilePromise = null; pairReconcileUid = ''; }
    });
    return pairReconcilePromise;
  }
  async function resumePairedSessionIfNeeded() {
    if (!auth || auth.currentUser) return;
    try {
      const pair = await requestPairedSession();
      if (!pair.active || typeof pair.customToken !== 'string' || auth.currentUser) return;
      const result = await auth.signInWithCustomToken(pair.customToken);
      if (!result.user || result.user.uid !== String(pair.uid)) {
        await auth.signOut();
        throw new Error('The paired account UID did not match the signed Firebase token.');
      }
    } catch (error) {
      console.warn('Automatic sign-in for the paired browser was unavailable:', error.message || error);
    }
  }
  function attachSessionListener(currentUser) {
    if (sessionRef) { try { sessionRef.off('value', sessionRef._apkSessionCallback); } catch (_) {} }
    const baseline = Date.parse(currentUser.metadata?.lastSignInTime || '') || 0;
    const ref = db.ref(`users/${currentUser.uid}/authSessions/${getBrowserSyncId()}`);
    const callback = snapshot => {
      const value = snapshot.val();
      if (!value || value.active !== false || !value.sourceOrigin || value.sourceOrigin === location.origin) return;
      if (Number(value.updatedAt || 0) <= baseline || !user || user.uid !== currentUser.uid) return;
      auth.signOut().catch(error => console.warn('Cross-site sign-out could not be applied:', error.message || error));
    };
    ref._apkSessionCallback = callback;
    ref.on('value', callback, error => console.warn('Cross-site authentication listener failed:', error.code || error.message));
    sessionRef = ref;
  }
  async function refreshPolicy() {
    if (!user) return;
    if (refreshInFlight) { refreshQueued = true; return; }
    refreshInFlight = true;
    const uid = user.uid;
    try {
      // Read entitlement status through the APK Creator backend (same origin).
      // This avoids browser CORS failures when Online Premium is hosted on another origin.
      const idToken = await currentUserToken();
      const response = await fetch('/api/account/status', {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}`, Accept: 'application/json' },
        cache: 'no-store'
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || result.error || `Account status request failed (HTTP ${response.status}).`);
      if (!user || user.uid !== uid) return;
      if (!result.success || !result.account) throw new Error('The entitlement API returned no account policy.');
      policy = result.account;
      statusError = null;
      window.apkBuildEntitlement = { ready: true, canBuild: !!result.account.canBuild, reason: result.account.canBuild ? '' : 'Your daily build limit has been reached and no build credits remain.', uid, ...result.account };
      if (subscriptionError || creditsError || dailyUsageError) {
        // The secure backend can verify the account independently; keep the account
        // display conservative when direct realtime reads are denied by database rules.
        statusError = null;
      }
      setMessage('Subscription, daily allowance, and credits are synced with APK Creator Pro.');
    } catch (error) {
      if (user && user.uid === uid) {
        statusError = error.message || String(error);
        window.apkBuildEntitlement = { ready: false, canBuild: false, reason: `Unable to verify your account: ${statusError}`, uid };
        policy = null;
        setMessage(`Unable to verify your account: ${statusError}`, true);
      }
    } finally {
      refreshInFlight = false;
      render();
      if (refreshQueued) { refreshQueued = false; void refreshPolicy(); }
    }
  }
  function attachAccountListeners(currentUser) {
    stopListeners();
    const generation = ++loadGeneration;
    policy = null; statusError = null; subscription = null; credits = null;
    subscriptionError = null; creditsError = null; dailyUsageError = null;
    dayKey = utcDayKey();
    render();
    setMessage('Loading subscription and build credits from APK Creator Pro…');
    const refs = [
      { ref: db.ref(`users/${currentUser.uid}/subscription`), kind: 'subscription' },
      { ref: db.ref(`users/${currentUser.uid}/credits/balance`), kind: 'credits' },
      { ref: db.ref(`users/${currentUser.uid}/buildAccounting/daily/${dayKey}`), kind: 'daily' }
    ];
    for (const item of refs) {
      let initialized = false;
      const callback = snapshot => {
        if (generation !== loadGeneration || !user || user.uid !== currentUser.uid) return;
        const isInitialSnapshot = !initialized;
        initialized = true;
        if (item.kind === 'subscription') { subscription = snapshot.val() || null; subscriptionError = null; }
        if (item.kind === 'credits') { credits = Math.max(0, Math.floor(Number(snapshot.val() || 0))); creditsError = null; }
        if (item.kind === 'daily') dailyUsageError = null;
        render();
        if (!isInitialSnapshot) void refreshPolicy();
      };
      const onError = error => {
        if (generation !== loadGeneration) return;
        if (item.kind === 'subscription') subscriptionError = error.code || error.message || 'subscription-read-failed';
        if (item.kind === 'credits') creditsError = error.code || error.message || 'credits-read-failed';
        if (item.kind === 'daily') dailyUsageError = error.code || error.message || 'daily-quota-read-failed';
        // The Pro backend remains authoritative. A direct listener error is shown
        // in the account panel but is not treated as trusted quota data.
        render();
      };
      item.ref.on('value', callback, onError);
      listeners.push({ ref: item.ref, callback });
    }
    attachSessionListener(currentUser);
    void refreshPolicy();
  }
  function showPanel() {
    $('genericPopover')?.classList.add('hidden');
    $('accountOverlay')?.classList.remove('hidden');
    render();
    if (!window.apkFirebaseReady) {
      setMessage('Firebase is not initialized. Check the network and Firebase Web configuration.', true);
      return;
    }
    if (!user) {
      setMessage('Select Sign in to open APK Creator Pro. After you sign in there, this site will synchronize automatically.');
    }
  }
  function signIn() {
    if (!auth) {
      setMessage('Firebase is unavailable. Check your internet connection and reload.', true);
      return;
    }
    setMessage('Opening APK Creator Pro sign-in…');
    // The Premium page owns the Google login panel and authoritative account data.
    // The secure bridge returns a short-lived custom-token response through postMessage;
    // no authentication token is placed in the URL, cookies, or localStorage.
    startProSync({ automatic: true });
  }
  async function signOut() {
    if (!auth || !user) return;
    const oldUser = user;
    const syncPromise = publishSession('logout', oldUser);
    try {
      await auth.signOut();
      setMessage('Signed out.');
      syncPromise.catch(error => {
        console.warn('Could not broadcast cross-site sign-out:', error.message || error);
        setMessage('Signed out here. The other website may need a refresh because cross-site session sync was unavailable.', true);
      });
    } catch (error) {
      await syncPromise.catch(() => {});
      setMessage(`Sign-out failed: ${error.message || error}`, true);
    }
  }
  async function refresh() {
    if (!user) { setMessage('Sign in first to load your account.'); return; }
    const currentUser = user;
    window.apkAuthPairSyncReady = false;
    window.apkAuthPairSyncError = '';
    setMessage('Refreshing paired session and account entitlement…');
    policy = null; statusError = null; render();
    try {
      await reconcileAuthenticatedSession(currentUser);
      if (!auth.currentUser || auth.currentUser.uid !== currentUser.uid || !user || user.uid !== currentUser.uid) return;
      window.apkAuthPairSyncReady = true;
      await refreshPolicy();
    } catch (error) {
      window.apkAuthPairSyncReady = false;
      window.apkAuthPairSyncError = error.message || String(error);
      window.apkBuildEntitlement = { ready: false, canBuild: false, reason: `Account synchronization failed: ${window.apkAuthPairSyncError}`, uid: currentUser.uid };
      render();
      setMessage(`Account synchronization failed: ${error.message || error}`, true);
    }
  }
  function makeNonce() {
    const bytes = new Uint8Array(32); crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }
  function startProSync(options = {}) {
    const automatic = !!options.automatic;
    let proUrl;
    try { proUrl = new URL(PREMIUM_URL); } catch (_) { setMessage('APK Creator Pro URL is invalid.', true); return false; }
    const nonce = makeNonce();
    const syncId = getBrowserSyncId();
    proUrl.searchParams.set('apkAuthBridge', '1');
    proUrl.searchParams.set('apkAuthBridgeNonce', nonce);
    proUrl.searchParams.set('apkAuthBridgeTarget', location.origin);
    proUrl.searchParams.set('apkAuthBridgeSyncId', syncId);
    let popup = options.popup || null, timeout = null;
    const cleanup = () => { window.removeEventListener('message', onMessage); if (timeout) clearTimeout(timeout); };
    const onMessage = async event => {
      if (!popup || event.source !== popup || event.origin !== proUrl.origin) return;
      const data = event.data || {};
      if (data.type !== 'apkcreator-auth-bridge' || data.nonce !== nonce || typeof data.customToken !== 'string' || typeof data.uid !== 'string') return;
      cleanup();
      try {
        const activeUser = auth && auth.currentUser;
        if (activeUser && activeUser.uid === data.uid) {
          // The same account is already authenticated here. Do not sign it in again;
          // the bridge has now paired both sites under the same browser sync ID.
          window.apkAuthPairSyncReady = true;
          window.apkAuthPairSyncError = '';
          setMessage('Automatic account sync is active for this browser.');
          await refreshPolicy();
          return;
        }
        if (activeUser && activeUser.uid !== data.uid) {
          throw new Error('The other website returned a different account. No account was switched; use the same Google account on both sites.');
        }
        const result = await auth.signInWithCustomToken(data.customToken);
        if (!result.user || result.user.uid !== data.uid) {
          await auth.signOut();
          throw new Error('The account ID did not match the secure handoff.');
        }
        setMessage('Signed in using the same Firebase account as APK Creator Pro.');
      } catch (error) { setMessage(`Could not synchronize the account: ${error.message || error}`, true); }
    };
    window.addEventListener('message', onMessage);
    if (!popup) {
      popup = window.open(proUrl.toString(), BRIDGE_WINDOW_NAME);
    } else {
      try { popup.location.replace(proUrl.toString()); }
      catch (_) { popup = window.open(proUrl.toString(), BRIDGE_WINDOW_NAME); }
    }
    if (!popup) {
      cleanup();
      setMessage(automatic
        ? 'The browser blocked the APK Creator Pro tab. Allow popups for this site and click Sign in again.'
        : 'The browser blocked APK Creator Pro. Allow popups for this site and try again.', true);
      return false;
    }
    setMessage(automatic
      ? 'APK Creator Pro is open in another tab. Sign in there; this account will synchronize automatically.'
      : 'Waiting for APK Creator Pro to securely confirm the account…');
    timeout = window.setTimeout(() => {
      cleanup();
      setMessage('Account synchronization timed out. Check that APK Creator Pro is available and both website origins are allowed by the authentication backend.', true);
    }, 120000);
    return true;
  }
  async function completePendingBridge(currentUser) {
    if (!pendingBridge || bridgeFinished || !window.opener || !currentUser) return;
    let target;
    try { target = new URL(bridgeTargetOrigin); } catch (_) { return; }
    const secureTarget = target.protocol === 'https:' || (target.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(target.hostname));
    if (target.origin !== bridgeTargetOrigin || !secureTarget) return;
    bridgeFinished = true;
    try {
      const token = await currentUser.getIdToken();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      let response;
      try {
        response = await fetch(`${PRO_API_BASE}/api/auth/bridge-token`, {
          method: 'POST', cache: 'no-store', signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ targetOrigin: bridgeTargetOrigin, nonce: bridgeNonce })
        });
      } finally { clearTimeout(timeout); }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || `Account handoff failed (HTTP ${response.status}).`);
      if (data.nonce !== bridgeNonce || data.targetOrigin !== bridgeTargetOrigin || data.uid !== currentUser.uid || typeof data.customToken !== 'string') throw new Error('The server returned an invalid account handoff response.');
      window.opener.postMessage({ type: 'apkcreator-auth-bridge', nonce: bridgeNonce, uid: data.uid, customToken: data.customToken }, bridgeTargetOrigin);
      const clean = new URL(location.href);
      ['apkAuthBridge', 'apkAuthBridgeNonce', 'apkAuthBridgeTarget', 'apkAuthBridgeSyncId'].forEach(key => clean.searchParams.delete(key));
      history.replaceState(history.state, '', clean.pathname + clean.search + clean.hash);
      window.setTimeout(() => window.close(), 250);
    } catch (error) {
      bridgeFinished = false;
      setMessage(`Secure account handoff failed: ${error.message || error}`, true);
    }
  }
  function bindPublicSignal() {
    if (signalRef) signalRef.off();
    signalRef = db.ref('authSyncSignal');
    signalRef.on('value', snapshot => {
      const value = snapshot.val();
      if (!value || !value.revision || String(value.revision) === lastSignalRevision) return;
      lastSignalRevision = String(value.revision);
      window.apkAuthSyncSignal = { action: value.action, at: value.at };
      if (value.action === 'login' || value.action === 'logout') {
        const current = user;
        if (current) void reconcileAuthenticatedSession(current).catch(error => {
          window.apkBuildEntitlement = { ready: false, canBuild: false, reason: 'Unable to verify the paired account session. Please retry.', uid: current.uid };
          render();
          setMessage(`Cross-site account synchronization failed: ${error.message || error}`, true);
        });
        else if (value.action === 'login') void resumePairedSessionIfNeeded();
      }
      if (!user && value.action === 'login' && !$('accountOverlay')?.classList.contains('hidden')) setMessage('A sign-in event was detected. Checking the paired account session…');
    }, error => console.warn('Cross-site login signal unavailable:', error.code || error.message));
  }
  function init() {
    $('accountCloseButton')?.addEventListener('click', hidePanel);
    $('accountOverlay')?.addEventListener('click', event => { if (event.target === $('accountOverlay')) hidePanel(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') hidePanel(); });
    $('accountSignInButton')?.addEventListener('click', signIn);
    $('accountSignOutButton')?.addEventListener('click', signOut);
    $('accountRefreshButton')?.addEventListener('click', refresh);
    window.openFirebaseAccountPanel = showPanel;
    if (!window.firebase || !firebase.apps) { setMessage('Firebase SDK could not load. Check network access to gstatic.com.', true); return; }
    try {
      if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
      auth = firebase.auth(); db = firebase.database();
      window.apkFirebaseReady = true;
      window.apkFirebase = { auth, database: db };
      window.apkFirebase.auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(error => console.warn('Could not enable Firebase local persistence:', error.message || error));
      window.apkBuildEntitlement = { ready: false, canBuild: false, reason: 'Please sign in to build an APK.', uid: null };
      auth.onAuthStateChanged(async nextUser => {
        const generation = ++authStateGeneration;
        const currentUser = nextUser || null;
        user = currentUser;
        window.apkFirebaseUser = currentUser;
        window.apkAuthPairSyncReady = !currentUser;
        window.apkAuthPairSyncError = '';
        if (currentUser) {
          attachAccountListeners(currentUser);
          if (!$('accountOverlay').classList.contains('hidden')) setMessage('Signed in. Verifying paired session, subscription and credits…');
          window.dispatchEvent(new CustomEvent('apkcreator-auth-changed', { detail: { user: { uid: currentUser.uid, email: currentUser.email, displayName: currentUser.displayName } } }));
          void (async () => {
            try {
              await reconcileAuthenticatedSession(currentUser);
              await completePendingBridge(currentUser);
              if (generation === authStateGeneration && auth.currentUser && auth.currentUser.uid === currentUser.uid) {
                window.apkAuthPairSyncReady = true;
                window.apkAuthPairSyncError = '';
                await refreshPolicy();
              }
            } catch (error) {
              console.warn('Cross-site account reconciliation failed:', error.message || error);
              if (generation === authStateGeneration && auth.currentUser && auth.currentUser.uid === currentUser.uid) {
                window.apkAuthPairSyncReady = false;
                window.apkAuthPairSyncError = error.message || String(error);
                window.apkBuildEntitlement = { ready: false, canBuild: false, reason: `Unable to verify your paired account: ${window.apkAuthPairSyncError}`, uid: currentUser.uid };
                render();
                if (!$('accountOverlay').classList.contains('hidden')) setMessage(`Account synchronization failed: ${error.message || error}`, true);
              }
            }
          })();
        } else {
          loadGeneration++; stopListeners(); policy = null; statusError = null; subscription = null; credits = null;
          subscriptionError = null; creditsError = null; dailyUsageError = null;
          window.apkAuthPairSyncError = '';
          window.apkBuildEntitlement = { ready: false, canBuild: false, reason: 'Please sign in to build an APK.', uid: null };
          render(); setMessage('Select Sign in to open APK Creator Pro and load your subscription and build credits.');
          window.dispatchEvent(new CustomEvent('apkcreator-auth-changed', { detail: { user: null } }));
          if (pendingBridge && window.opener) showPanel();
        }
      }, error => { console.error('Firebase auth state listener error:', error); statusError = error.message || String(error); render(); setMessage(`Could not read sign-in state: ${statusError}`, true); });
      bindPublicSignal();
    } catch (error) { console.error('Firebase initialization failed:', error); setMessage(`Firebase initialization failed: ${error.message || error}`, true); }
  }
  window.addEventListener('focus', () => {
    const nextDay = utcDayKey();
    if (user && nextDay !== dayKey) attachAccountListeners(user);
    else if (user) void refreshPolicy();
    else if (auth) void resumePairedSessionIfNeeded();
  });
  // Reconcile in the background. Firebase's LOCAL persistence caches this site's
  // own login; the 256-bit browser pair ID is the only additional local value saved.
  // Never write Firebase ID tokens or custom tokens to cookies/localStorage.
  window.setInterval(() => {
    if (document.visibilityState === 'hidden' || !auth) return;
    if (user && auth.currentUser && user.uid === auth.currentUser.uid) {
      void reconcileAuthenticatedSession(user).catch(error => console.warn('Background auth reconciliation failed:', error.message || error));
      void refreshPolicy();
    } else if (!auth.currentUser) {
      void resumePairedSessionIfNeeded();
    }
  }, AUTO_SYNC_INTERVAL_MS);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
