# Shared account synchronization and entitlement troubleshooting

## What is shared

Both sites use Firebase project `login-page-ea453`. The Online Premium backend is authoritative for subscription state, build usage, and purchased credits. The APK Creator frontend reads `/api/builds/status`; it does not calculate subscription entitlements locally. Build requests are checked again by the APK Creator backend through the authenticated `/api/builds/reserve` bridge before GitHub Actions is dispatched.

## Automatic browser pairing and session cache

Firebase Authentication uses its supported `LOCAL` persistence to remember the signed-in user separately on each origin. This avoids saving raw ID tokens or Firebase custom tokens in a custom cookie/localStorage key. The only extra browser value persisted by this app is a random 256-bit pair ID; it is not an authentication credential.

The APK Creator account panel uses the Premium website as the sign-in surface:

1. Clicking **Sign in with APK Creator Pro** opens the existing Premium website and its Google login panel in a new tab, with a random nonce, target origin, and 256-bit browser-pair ID.
2. After the user signs in on Premium, its existing bridge calls the secure backend `bridge-token` endpoint. The server validates the Firebase ID token, allowed target origin, and nonce, then returns a short-lived Firebase custom token in a no-store response.
3. The APK Creator tab accepts the response only from the expected Premium origin and only for the matching nonce, then verifies the returned Firebase UID. No custom token is written to cookies or local storage.
4. There is no separate **Sync from APK Creator Pro** button on the APK Creator account panel; the Sign in action initiates the first handoff. If the user is already signed in on Premium, the bridge can complete without another Google login.
5. After the two origins are paired, the backend and Realtime Database signal coordinate later login/logout changes. A background check also retries reconciliation every 20 seconds while the APK Creator page is visible.

**Browser limitation:** `http://localhost:8787` and `https://mayuresh-300.github.io` have separate localStorage/Firebase persistence. A new browser profile, incognito window, cleared site storage, or a first-time Premium login while the APK Creator page is already open but has never been paired cannot be detected by the other origin solely through local browser storage. The first cross-origin handoff needs the Sign in click to open the Premium bridge tab. Once paired, later changes sync automatically. If the browser blocks the new tab, allow popups for the APK Creator origin and click **Sign in with APK Creator Pro** again.

For local development, use `http://localhost:8787` consistently. `localhost`, `127.0.0.1`, the deployed Vercel hostname, and the Premium GitHub Pages hostname each count as a different origin and require their own pairing.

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
3. Click **Sign in with APK Creator Pro**, complete Google sign-in on the Premium website if prompted, and wait for the automatic handoff. Use **Refresh account** only if you want to request fresh entitlement data manually.
4. The panel's subscription, credits, daily limit, and daily usage use the authenticated same-origin APK Creator endpoint `/api/account/status`, which forwards the Firebase ID token server-to-server to Online Premium's `/api/builds/status` endpoint. This avoids browser-side CORS failures for the status request. A failure now includes the endpoint host/path and indicates whether the request timed out or could not be reached; this helps distinguish an API outage or incorrect URL from a CORS allowlist problem.
5. If `/api/account/status` returns HTTP 502 or 504, check that the Online Premium Render service is awake and its `/api/builds/status` endpoint responds. If it returns HTTP 503, check Firebase Admin credentials and `FIREBASE_DATABASE_URL` on the Online Premium backend. If the API returns HTTP 401, sign in again so Firebase can issue a fresh ID token. If it returns HTTP 403 during pairing, check both origin allowlists.
6. If `/api/health` says `entitlementConfigured: false`, check that `APK_CREATOR_PRO_API_URL` and the same valid `BUILD_BRIDGE_SHARED_SECRET` are set on the APK Creator backend.

## Build authorization

The browser's entitlement display is informational. The APK Creator server verifies the Firebase ID token and asks Online Premium to atomically reserve a daily build allowance or purchased credit. Direct API calls cannot bypass this check. The existing policy remains: 3 Free daily builds; the purchased subscription's configured daily limit (Gold 10/day; 1-Day/Platinum/Lifetime 200/day); then one purchased credit per accepted build. The reservation is released only when the workflow was not dispatched, as defined by the existing backend policy.

## Live testing limitation

Static source checks cannot prove that the Render environment variables, Firebase service account, database rules, Google authorized domains, GitHub token, and deployed Vercel/Render origins are correct. Complete the live checks above after deployment before treating account sync or build dispatch as production-verified.
