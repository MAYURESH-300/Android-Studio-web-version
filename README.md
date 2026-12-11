# Android Studio Web UI

Browser-based Android Studio-style workspace with a Node.js build API. GitHub Actions performs Android Gradle builds; the website submits the edited workspace ZIP and displays build status, logs, and APK downloads.

## Local development

Requirements: Node.js 24.x, Git, and a GitHub repository with Actions enabled.

1. Copy `.env.example` to `.env`.
2. Set `GITHUB_TOKEN_1` to a fine-grained GitHub token for the configured repository. Grant Contents read/write and Actions read/write permissions. Do not put tokens in frontend files.
3. Set `BUILD_ACCESS_PASSWORD` to a unique password of at least 16 characters.
4. For local hosting, set `WEB_ORIGIN=http://localhost:8787`.
5. From the repository root, run:

   ```powershell
   npm install
   npm start
   ```

   Or, to use the separate bridge package, run `npm install` and `npm start` inside `server/`.

6. Open `http://localhost:8787`.

The workflow name is fixed to `.github/workflows/build_apk.yml`. Do not rename it without updating the backend configuration.

## Vercel deployment

See [VERCEL-DEPLOY.md](VERCEL-DEPLOY.md). The frontend and API are served from the same Vercel deployment. Add the GitHub token and build password as server-side Vercel environment variables only. Keep the `build-api-base` meta tag empty for same-origin deployment.

## Security

- Never commit `.env`, GitHub tokens, or passwords.
- Revoke and replace any GitHub token previously exposed in a source archive or frontend code.
- Do not deploy `.env` files or `node_modules`.
- Vercel Functions have request-size limits; large project ZIP uploads may require a separate upload/storage backend.


## Firebase login, subscription credits, and cancellation

The account panel uses the same Firebase project as APK Creator Pro (`login-page-ea453`). It shows the server-verified plan, expiry, daily quota, and purchased build credits. Firebase sign-in persistence is local to each browser origin; browsers do not automatically share Firebase sessions across different domains. Use **Sync from APK Creator Pro** / **Sync from APK Creator Web** for the initial secure popup pairing. For local development at `http://localhost:8787`, initiate pairing from the APK Creator account panel using **Sync from APK Creator Pro**; the Premium website’s checked-in reverse-sync target defaults to the deployed Vercel origin. After pairing, both origins share an unguessable 256-bit pair ID stored locally on each origin; the Pro backend records the authenticated Firebase UID for that pair. Later login/logout events are reconciled across open tabs. See `ACCOUNT-SYNC-TROUBLESHOOTING.md` for exact configuration and diagnostics. Any automatic cross-origin sign-in uses a fresh server-minted Firebase custom token from a no-store response, validates the target origin and nonce, and verifies the resulting UID. A website cannot infer another origin's Firebase state before that initial pairing.

Before publishing, configure the Web backend environment variables:

- `GITHUB_REPO_1` and `GITHUB_TOKEN_1` for the repository containing `.github/workflows/build_apk.yml` (token is server-side only).
- `APK_CREATOR_PRO_API_URL=https://online-premium-website-for-app.onrender.com`.
- `BUILD_BRIDGE_SHARED_SECRET`: a long random secret, identical on the Web backend and Pro Render backend. Replace the example placeholder; never expose this secret in frontend files.
- `WEB_ORIGIN`: exact frontend origins, comma-separated, including your Vercel URL and any local origins you actually use.
- `GITHUB_WORKFLOW=build_apk.yml` and `GITHUB_BASE_BRANCH=main` (if `main` is your actual default branch).

On APK Creator Pro's Render service, set the same `BUILD_BRIDGE_SHARED_SECRET`; ensure `ALLOWED_ORIGINS` and `AUTH_BRIDGE_ALLOWED_ORIGINS` include the exact Web origin. Add `mayuresh-300.github.io`, your actual Vercel hostname, and any local hostname to Firebase Authentication's authorized domains as applicable. Use valid existing Firebase Admin credentials and `FIREBASE_DATABASE_URL` on Render; never put a service-account key in the ZIP or frontend.

Deploy `FIREBASE_REALTIME_DATABASE_RULES.json` to the existing Firebase Realtime Database Rules after reviewing it against any extra data paths your application uses. The rules keep client writes to subscriptions, credits, payment records, and build-accounting records disabled. Server Admin writes bypass those client rules.

The backend enforces the existing quota model server-side: 3 daily free builds, the configured active subscription daily allowance (Gold: 10/day; the existing 1-Day/Platinum/Lifetime products: 200/day), then one purchased credit per accepted build. Usage is stored in `users/{uid}/buildAccounting/daily/{UTC-date}`; reservations use unique request IDs and atomic Realtime Database transactions. A reservation is refunded only if the workflow was not dispatched. Accepted GitHub Actions runs remain charged even if they later fail or are canceled, because the previous source did not define a different failure-refund rule. Review this commercial policy before production if you intend to change it.

The Stop button turns green immediately to indicate that cancellation was requested. The backend records cancellation intent, aborts a pending browser submission where applicable, and asks GitHub Actions to cancel the specific owned workflow run. The UI reports final cancellation only after the run status confirms it.

Check `/api/health` on the Web service; `entitlementConfigured` must be `true`. Static syntax validation does not replace a live test with valid Firebase Admin credentials and repository-scoped GitHub tokens. Do not claim the end-to-end flow is live until you have tested it after deployment.
