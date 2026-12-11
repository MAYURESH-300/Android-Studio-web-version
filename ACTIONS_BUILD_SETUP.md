# GitHub Actions APK build setup

## Required workflow

The repository must contain `.github/workflows/build_apk.yml` on its default branch. Keep that exact filename because the build bridge dispatches `build_apk.yml`.

The workflow checks out the selected temporary build branch, extracts `workspace/project.zip`, runs `./gradlew assembleDebug --no-daemon --stacktrace`, and uploads the Debug APK artifact.

## Repository and token

The default repository in `.env.example` is `MAYURESH-300/Android-Studio-web-version-`. If your workflow is stored in a different repository, set `GITHUB_REPO_1` to that exact `OWNER/REPOSITORY`.

Use a fine-grained GitHub token restricted to the target repository with Contents read/write and Actions read/write permissions. Keep it in the server's `.env` or Vercel environment variables. Never put it in `app.js`, HTML, localStorage, or a committed file.

## Build flow

1. The browser packages the edited workspace into a ZIP.
2. The server uploads the ZIP to `workspace/project.zip` on a temporary branch.
3. The server dispatches `build_apk.yml` against that branch.
4. GitHub Actions extracts the ZIP, runs Gradle, and uploads the APK artifact.
5. The UI displays the build logs and provides an APK download.

The workflow must support `workflow_dispatch` and must be present on the repository's default branch.
