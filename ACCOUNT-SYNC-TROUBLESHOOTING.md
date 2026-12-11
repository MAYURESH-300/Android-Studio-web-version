# Shared account synchronization and entitlement troubleshooting

## What is shared

Both sites use Firebase project `login-page-ea453`. The Online Premium backend is authoritative for subscription state, build usage, and purchased credits. The APK Creator frontend reads `/api/builds/status`; it does not calculate subscription entitlements locally. Build requests are checked again by the APK Creator backend through the authenticated `/api/builds/reserve` bridge before GitHub Actions is dispatched.

## First-time browser pairing

Firebase Authentication persistence is origin-scoped. `https://mayuresh-300.github.io` and `http://localhost:8787` do not share localStorage or Firebase's local session automatically. Pair the two origins once in the same browser profile:

1. Open APK Creator at `http://localhost:8787` and open its account panel.
2. Choose **Sync from APK Creator Pro**. This opens the Online Premium site in a popup with a one-time nonce and the browser-pair ID.
3. If the Online Premium site asks for Google sign-in, sign in there. If already signed in, it hands the existing Firebase account back to APK Creator.
4. Keep popups enabled until the handoff completes. Both sites should then show the same Firebase UID/account.
5. After pairing, the two origins retain the shared random pair ID locally. Later login/logout events are coordinated through the Premium backend and Firebase Realtime Database signal.

The reverse **Sync from APK Creator Web** action on Online Premium can also initiate pairing. It uses the configured `apk-creator-web-url` in Online Premium's `index.html`; the checked-in default is the deployed Vercel origin. For local development, use the APK Creator account panel's **Sync from APK Creator Pro** action so the popup is opened from the actual `localhost:8787` origin.

A browser profile, incognito window, different browser, or cleared site storage has a different pair ID and must be paired again. The mechanism intentionally does not claim that unrelated browser profiles share sessions.

## Required backend configuration

### Online Premium Render service

Set these server-side environment variables:

- `FIREBASE_PROJECT_ID=login-page-ea453`
- `FIREBASE_DATABASE_URL=https://login-page-ea453-default-rtdb.asia-southeast1.firebasedatabase.app`
- `FIREBASE_SERVICE_ACCOUNT_JSON` or `FIREBASE_SERVICE_ACCOUNT_PATH`
- `BUILD_BRIDGE_SHARED_SECRET=<a random secret of at least 32 characters>`
- `ALLOWED_ORIGINS=https://mayuresh-300.github.io,https://android-studio-web-version-coral.vercel.app,http://localhost:8787,http://127.0.0.1:8787`
- `AUTH_BRIDGE_ALLOWED_ORIGINS=https://mayuresh-300.github.io,https://android-studio-web-version-coral.vercel.app,http://localhost:8787,http://127.0.0.1:8787`

Use the actual deployed APK Creator origin if it differs from the example. Origins must be exact scheme + hostname + port, without a path or trailing slash.

### APK Creator backend

Set these server-side variables in the local root `.env` or Vercel project settings:

- `APK_CREATOR_PRO_API_URL=https://online-premium-website-for-app.onrender.com`
- `BUILD_BRIDGE_SHARED_SECRET=<the exact same secret as Online Premium>`
- `WEB_ORIGIN=http://localhost:8787,http://127.0.0.1:8787,https://android-studio-web-version-coral.vercel.app`
- `GITHUB_REPO_1` and `GITHUB_TOKEN_1` for the repository that owns the build workflow

Never put the shared secret, Firebase Admin service account, or GitHub token in frontend JavaScript or HTML. Restart the local server or redeploy Vercel after changing environment variables.

## Diagnose the account panel

1. Open `https://online-premium-website-for-app.onrender.com/api/info`. It should return JSON identifying the Online Premium API.
2. Open `https://YOUR-APK-CREATOR-ORIGIN/api/health`. It should return `ok: true` and `entitlementConfigured: true`.
3. Sign in, complete the first-time pairing, then click **Refresh account**.
4. The panel's subscription, credits, daily limit, and daily usage come from the authenticated `/api/builds/status` response. A failure now includes the endpoint host/path and indicates whether the request timed out or could not be reached; this helps distinguish an API outage or incorrect URL from a CORS allowlist problem.
5. If the API is reachable but returns HTTP 503, check Firebase Admin credentials and `FIREBASE_DATABASE_URL` on the Online Premium backend. If the API returns HTTP 401, sign in again so Firebase can issue a fresh ID token. If it returns HTTP 403 during pairing, check both origin allowlists.
6. If `/api/health` says `entitlementConfigured: false`, check that `APK_CREATOR_PRO_API_URL` and the same valid `BUILD_BRIDGE_SHARED_SECRET` are set on the APK Creator backend.

## Build authorization

The browser's entitlement display is informational. The APK Creator server verifies the Firebase ID token and asks Online Premium to atomically reserve a daily build allowance or purchased credit. Direct API calls cannot bypass this check. The existing policy remains: 3 Free daily builds; the purchased subscription's configured daily limit (Gold 10/day; 1-Day/Platinum/Lifetime 200/day); then one purchased credit per accepted build. The reservation is released only when the workflow was not dispatched, as defined by the existing backend policy.

## Live testing limitation

Static source checks cannot prove that the Render environment variables, Firebase service account, database rules, Google authorized domains, GitHub token, and deployed Vercel/Render origins are correct. Complete the live checks above after deployment before treating account sync or build dispatch as production-verified.
