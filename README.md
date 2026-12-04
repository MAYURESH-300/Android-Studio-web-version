# AndroidStudioWebUI — online Android APK build workspace

This package contains the Android Studio-style browser workspace and a small Node.js build bridge. GitHub Actions performs the actual Gradle build. The bridge keeps your GitHub token on the server, uploads the current edited workspace ZIP to a temporary branch, starts the repository workflow, polls run/job status, fetches completed logs, and streams APK downloads to the browser.

## Run locally

Requirements: Node.js 20+ and the GitHub repository `MAYURESH-300/Android-Studio-web-version` with Actions enabled.

1. Open or create the `.env` file in the website root (the same folder as `index.html` and `app.js`).
2. Configure Server 1 and optionally Server 2. The server reads this single root `.env`; `server/.env.example` is only a reference template.

   ```dotenv
   GITHUB_SERVER_1_NAME=Primary Server
   GITHUB_REPO_1=MAYURESH-300/Android-Studio-web-version
   GITHUB_TOKEN_1=YOUR_PRIMARY_TOKEN

   GITHUB_SERVER_2_NAME=Backup Server
   GITHUB_REPO_2=OWNER/SECOND_REPOSITORY
   GITHUB_TOKEN_2=YOUR_SECOND_TOKEN
   ```

3. Each token should be a fine-grained token limited to its repository, with repository Contents read/write and Actions read/write permissions. Do not reuse any token that was ever embedded in frontend code or uploaded source.
4. From a terminal in `server/`, run `npm install` and then `npm start`.
5. Open `http://localhost:8787`. Do not open `index.html` as a `file://` URL for build integration.
6. Click the green Run button. The site creates a ZIP from the currently edited workspace, uploads it, and starts the Debug APK workflow. The terminal shows job/step status and build logs; artifact buttons display the actual APK size when available.

Use the toolbar server selector to choose Auto server, Server 1, or Server 2. Auto mode rotates between configured profiles on successive builds. The workflow filename is deliberately fixed to `.github/workflows/build_apk.yml` so it cannot silently switch to a different workflow name.

## Security

The root `.env` is ignored by Git. Never put the GitHub token in `app.js`, HTML, localStorage, sessionStorage, or a downloadable ZIP. Revoke any token exposed in an earlier upload and use a fresh token.

GitHub Pages alone cannot run this Node API or protect a GitHub write token. For online deployment, run the Node server on a trusted Node-capable host and serve the frontend from that server or configure a trusted HTTPS backend. Do not deploy the actual `.env` file.

## Workflow

Use `.github/workflows/build_apk.yml` in `MAYURESH-300/Android-Studio-web-version` and commit it to the repository's default branch. It runs `./gradlew assembleDebug --no-daemon --stacktrace` and uploads `app-debug`. The server creates a temporary `web-build-*` branch containing the browser-edited ZIP at `workspace/project.zip`, then dispatches `build_apk.yml` against that branch. The workflow checks out the branch, extracts the ZIP, and builds the Debug APK. Temporary build branches are deleted after the server observes completion.

## Explorer indentation

Each nested directory level has its own left padding and subtle vertical guide. The file rows no longer add a second depth-based spacer, preventing inconsistent/doubled indentation.

## Limits

- The standard GitHub Actions API exposes live job/step states while a build is running; full raw log text is fetched after the run completes, because the normal Actions log-download endpoint is not a streaming terminal endpoint.
- Building user-supplied Gradle projects executes their build scripts. Restrict access to the build bridge and issue a least-privilege GitHub token.


### Build API connection (HTTP 405)

The UI sends build API requests to `http://localhost:8787` by default so opening the UI from a static development server does not send `POST /api/build` to the wrong server. Start the Node bridge from the `server` directory with `npm start`, then open `http://localhost:8787`. The GitHub workflow remains `.github/workflows/build_apk.yml`; the root `.env` continues to use `GITHUB_REPO_1` and `GITHUB_TOKEN_1`.


## Automatic build-server switching

The toolbar server selector defaults to **Auto server**. Automatic mode rotates across configured GitHub Actions servers for each new build. Server 1 uses the existing `GITHUB_REPO_1` and `GITHUB_TOKEN_1` settings. To enable Server 2, add `GITHUB_SERVER_2_NAME`, `GITHUB_REPO_2`, and `GITHUB_TOKEN_2` to the root `.env`, then restart the bridge. Optional `GITHUB_SERVER_1_NAME` and `GITHUB_SERVER_2_NAME` values customize the selector labels. Tokens remain server-side and are never returned by `/api/servers`.

The top toolbar fullscreen button uses the browser Fullscreen API. Settings is available at the bottom of the left tool rail below Problems.


## Two GitHub build servers

Configure both servers in the **project-root `.env`** file (the same folder as `index.html` and `app.js`). The server reads this root file only; `server/.env.example` is a reference, not a second active configuration file. After changing `.env`, stop the running bridge with `Ctrl+C` and run `npm start` again.

```dotenv
GITHUB_SERVER_1_NAME=Primary Server
GITHUB_REPO_1=MAYURESH-300/Android-Studio-web-version
GITHUB_TOKEN_1=YOUR_PRIMARY_TOKEN
GITHUB_SERVER_2_NAME=Backup Server
GITHUB_REPO_2=OWNER/SECOND_REPOSITORY
GITHUB_TOKEN_2=YOUR_SECOND_TOKEN
```

Each repository must contain `.github/workflows/build_apk.yml`, and each token must have Actions and repository contents permissions needed by the build bridge. The server selector reads the configured names and status from `/api/servers`.


## Troubleshooting: `Build could not start · Failed to fetch`

The root `.env` is intentionally a local server configuration file and must not be committed to GitHub. `server/server.js` loads it from the project root when `npm start` runs. A missing local `.env` normally produces a structured HTTP 503 configuration error; a browser `Failed to fetch` means the browser did not receive a response from the API (for example, the bridge is not running, the port is wrong, CORS rejected the origin, or a published HTTPS page is trying to use a local-only API).

For local use, keep the root `.env` beside `index.html` and `app.js`, restart the bridge, and open `http://localhost:8787`:

```powershell
# In the project root, verify the local configuration file exists without printing the token
Test-Path .env
# Restart from the server directory
Set-Location .\server
npm start
```

The UI now checks `/api/health` before packaging a ZIP. It reports a detailed connection error if the bridge is unreachable, or names the missing `GITHUB_REPO_n` / `GITHUB_TOKEN_n` settings if the local `.env` has no configured server.

If the UI itself is published on GitHub Pages or another remote HTTPS host, `http://localhost:8787` points to each visitor's own computer. Host the Node.js bridge behind a reachable HTTPS API endpoint and set the existing `<meta name="build-api-base" content="https://YOUR-API-HOST">` tag in `index.html` to that endpoint. Configure the backend's `WEB_ORIGIN` to the trusted frontend origin. Do not put tokens in the published frontend or commit `.env`.


## Avoid the browser local-device permission prompt on GitHub Pages

When this UI is served from GitHub Pages, it no longer attempts to contact `http://localhost:8787` by default. That avoids triggering the browser's local-device/local-network permission prompt. It also means builds cannot run from the published site until you deploy the Node.js build bridge to a reachable HTTPS host.

After deploying the backend, set the `build-api-base` meta tag in `index.html` to the backend URL, for example `<meta name="build-api-base" content="https://YOUR-API-HOST">`, and configure the backend `WEB_ORIGIN` to the exact published frontend origin. Keep the GitHub token in the backend's environment only; never put `.env` or tokens in the GitHub Pages repository. For local development, run `npm start` in `server` and open `http://localhost:8787`; localhost API access is only enabled automatically for a locally hosted page.
