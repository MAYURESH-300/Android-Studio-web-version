# Deploy Android Studio Web UI to Vercel and build APKs with GitHub Actions

This version keeps the existing frontend and calls the serverless API under `/api/*`. GitHub Actions remains responsible for compiling APKs. The Vercel function only submits workflow requests, reads build status/logs, and downloads artifacts.

## 1. Push to GitHub

Copy these changes into the root of the repository that contains `index.html`, `app.js`, and `.github/workflows/build_apk.yml`:

- `package.json` (pins Node to `24.x` and declares API dependencies)
- `vercel.json`
- `api/[...path].js`
- updated `server/server.js` and `server/package.json`

The account panel and Firebase-authenticated build controls are integrated into `app.js` and `firebase-account.js`. The backend calls APK Creator Pro's trusted API to enforce the user's daily quota and credits before dispatching `.github/workflows/build_apk.yml`. Do not commit `.env`, GitHub tokens, service-account JSON, shared bridge secrets, or `node_modules`.

## 2. Import the repository into Vercel

1. Open https://vercel.com/new and import the GitHub repository.
2. Set **Root Directory** to the repository root (the folder containing `index.html` and `vercel.json`).
3. Use the default build settings for a static HTML site. No framework preset is required; the root files are served as static assets and `api/[...path].js` is deployed as a Node.js Function.
4. Deploy. The website and API use the same Vercel hostname. The current project defaults to `https://android-studio-web-version-coral.vercel.app`; update the `build-api-base` meta tag in `index.html` if you deploy under another URL. The API route is served by `api/[...path].js`.

## 3. Configure Environment Variables in Vercel

Project → Settings → Environment Variables. Add to Production (and Preview only if you intend to test there):

- `GITHUB_REPO_1` = `MAYURESH-300/Android-Studio-web-version-` (must be the repository that contains `build_apk.yml`)
- `GITHUB_TOKEN_1` = a fine-grained token with Contents read/write and Actions read/write access to that repository
- `GITHUB_WORKFLOW` = `build_apk.yml`
- `GITHUB_BASE_BRANCH` = `main` (change if your default branch differs)
- `APK_CREATOR_PRO_API_URL` = `https://online-premium-website-for-app.onrender.com`
- `BUILD_BRIDGE_SHARED_SECRET` = a long random secret; set the identical value on APK Creator Pro's Render backend (generate a new secret, do not use the example placeholder)
- `WEB_ORIGIN` = exact deployed frontend origin(s), comma-separated without trailing slashes, for example `https://android-studio-web-version-coral.vercel.app`
- `GITHUB_WORKFLOW` = `build_apk.yml`
- `GITHUB_BASE_BRANCH` = `main` (or the actual default branch)
- `BUILD_ACCESS_PASSWORD` is optional for the account-protected build endpoints; Firebase ID-token verification and Pro-side entitlement checks protect builds. It remains only as a legacy gate for non-user-scoped API paths.

Never put `GITHUB_TOKEN_1` in `index.html`, `app.js`, or any client-side environment variable. Vercel environment variables are server-side for this function. Redeploy after changing variables.

## 4. Test

Open `https://YOUR-PROJECT.vercel.app/api/health`. It should return JSON with `ok: true` and `entitlementConfigured: true`. Open the account panel and click **Sign in with APK Creator Pro**. It opens the Premium website and its Google login panel; after sign-in, the secure handoff automatically signs in this tab. Confirm the server-derived daily quota and credits load before starting a build. A successful health response alone does not prove Firebase Admin, GitHub permissions, or payment configuration is valid.

Check that the GitHub repository really has `.github/workflows/build_apk.yml` on its default branch and that the workflow supports `workflow_dispatch`. This backend dispatches the existing workflow with a temporary branch as its `ref`. Keep the workflow's ZIP checkout/extraction steps compatible with `workspace/project.zip`.

## 5. Fix the warnings in your deployment logs

- `engines: { "node": ">=20" }`: this package now pins `"node": "24.x"`, so Vercel will not silently select a future major release just because the range allows it. Node 24.x is supported by Vercel.
- `npm warn Unknown env config "cache-dir"`: this usually comes from an environment variable or `.npmrc` setting named `cache-dir`. Remove `cache-dir` from Vercel Environment Variables or `.npmrc`. If you need to configure npm's cache, use the supported `cache` setting instead. This warning is separate from GitHub Actions.

## Important Vercel request-size limit

Vercel Functions normally have a request/response body limit that can reject large project ZIP uploads with HTTP 413. Keep uploaded ZIPs below the limit for this initial implementation. For larger Android projects, use direct upload to object storage or a separate backend rather than forwarding large ZIPs through a Function. APK compilation itself stays on GitHub Actions and is not subject to Vercel Function execution time.

## Local development

Use the root `.env` only on your computer, with `GITHUB_REPO_1`, `GITHUB_TOKEN_1`, `GITHUB_WORKFLOW=build_apk.yml`, `APK_CREATOR_PRO_API_URL`, `BUILD_BRIDGE_SHARED_SECRET`, and an exact `WEB_ORIGIN`. Set the same bridge secret on Pro's Render service. Run `npm install` in the root for Vercel-compatible dependencies, or run `npm install` inside `server` for the local bridge. For local account sync, make sure Pro's `ALLOWED_ORIGINS` and `AUTH_BRIDGE_ALLOWED_ORIGINS` include the exact local origin (`http://localhost:8787` or your chosen local port). Never commit `.env`.
