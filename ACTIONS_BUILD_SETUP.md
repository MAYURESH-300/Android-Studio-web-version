# GitHub Actions APK build setup

## Workflow filename

The workflow file is `.github/workflows/build_apk.yml`. Keep that exact filename; the bridge is configured to dispatch `build_apk.yml`. The workflow produces a **Debug APK** using `./gradlew assembleDebug --no-daemon --stacktrace`.

Commit `.github/workflows/build_apk.yml` to the default branch of `MAYURESH-300/Android-Studio-web-version` before using the Build button. A workflow file that exists only inside the local downloaded ZIP is not automatically installed into GitHub.

## Environment configuration

The website root `.env` contains exactly two variables:

```dotenv
GITHUB_REPO_1=MAYURESH-300/Android-Studio-web-version
GITHUB_TOKEN_1=
```

Paste your new fine-grained GitHub token after `GITHUB_TOKEN_1=`. Grant the token repository Contents read/write and Actions read/write permissions, plus Metadata read access. Keep `.env` private and ignored by Git. Never place the token in frontend JavaScript, HTML, localStorage, or a downloadable ZIP.

## Build flow

1. The browser creates a ZIP from the current workspace, including edits not yet exported.
2. The website sends the ZIP to the Node.js build bridge.
3. The bridge validates the ZIP and creates a temporary branch from `main`.
4. It commits the ZIP to `workspace/project.zip` on that branch.
5. It dispatches `build_apk.yml` against the temporary branch.
6. GitHub Actions extracts the ZIP, builds the Debug APK, and uploads the artifact.
7. The web UI displays persistent terminal logs and the actual APK file size when APK metadata is available.

If the ZIP wraps the Android project in one outer directory, the bridge flattens that wrapper in the build copy so Gradle files land at the root. The exported workspace ZIP remains unchanged.

## Troubleshooting HTTP 404

- Verify `.github/workflows/build_apk.yml` is committed on the repository's default branch.
- Verify the repository name in the root `.env` is exactly `MAYURESH-300/Android-Studio-web-version`.
- Verify the token can access the repository and has Actions and Contents permissions.
- Verify GitHub Actions is enabled for the repository.

The bridge does not install the workflow into GitHub automatically. Commit it once; subsequent runs upload the latest browser-edited workspace ZIP.
