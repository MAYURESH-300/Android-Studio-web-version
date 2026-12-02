# Full Plan — High-Fidelity Android Studio Web UI

## 1. Goal and reference scope

Recreate the **visible desktop interface** in the two supplied screenshots as a browser-based UI. The design target is the Android Studio dark IDE view for an APK Creator project. The website should reproduce the visible spatial arrangement, tool rails, file/project tree, editor tabs, syntax colors, panel boundaries, toolbar actions, status strip, and vector icons—not just use similar names on unrelated cards.

The two screenshots show two states of the same workspace:

- **Manifest/editor state:** AndroidManifest.xml selected, Android project view at left, Gradle Scripts below the source tree, Text/Merged Manifest tabs at the editor bottom, and build/run controls across the top.
- **Kotlin/editor state:** ServerBuildService.kt selected with Kotlin syntax colors, line numbers, file tabs such as `.env`, `MainActivity.kt`, and `TestCodeEditorActivity.kt`, plus diagnostics indicators.

This first deliverable is a local front-end prototype. “Build”, “Run”, “Debug”, and “Sync” must not claim success until an actual Gradle/device/backend integration exists.

## 2. Visual specification

### 2.1 Layout regions

1. **Application top bar — 42 px target height**
   - Android Studio mark and main-menu/hamburger control.
   - Project selector labeled `APK Creator github+oracle`.
   - Git branch selector labeled `main`.
   - Device/profile selector `Resizable (Experimental) (2)` and run configuration `app`.
   - Build/hammer, play/run, debug, Gradle sync, overflow, search, settings and profile controls.
   - Thin vertical rules separate project identity, branch, run controls and global controls.

2. **Left tool-window rail — about 40 px**
   - Project/files icon selected, then structure, version control, more tool windows, build, terminal and problems.
   - Each button needs a tooltip, visible hover state, selected state and focus outline.

3. **Project tool window — initial width about 265 px**
   - Header contains `Android` view selector and compact actions for add/select/expand/collapse/overflow.
   - Tree nodes include `app`, `manifests`, `AndroidManifest.xml`, `kotlin+java`, `com.example`, source packages, `java (generated)`, `res`, generated resources, `google-services.json`, and `Gradle Scripts`.
   - Tree rows are dense, nested and expandable. The selected file uses a blue highlight and a slim left accent.
   - Folder icons must be actual vector assets with a transparent interior. Use `assets/folder-outline.svg`, not a Unicode square or emoji.

4. **Editor tab strip — about 37 px**
   - Reproduce compact horizontal file tabs and the thin cyan active-tab edge.
   - Include names seen in the reference: `apk_creation_system_report.txt`, `privacy_policy.txt`, `ServerBuildService.kt`, `AndroidManifest.xml`, `Implementation Plan`, `Task List`, `theme.css`, `TODO`, `.env`, `MainActivity.kt`, `TestCodeEditorActivity.kt`.
   - Selecting a tab changes code, breadcrumbs, diagnostics and status filename. Closing a tab should update active selection without leaving an empty editor.

5. **Editor header and source pane**
   - Breadcrumb path above source.
   - Line-number gutter separated from source with a vertical border.
   - Monospace source font, stable line spacing, no wrapping by default, horizontal scrolling where needed.
   - Basic language coloring for Kotlin, XML, Gradle Kotlin DSL, JSON, CSS, TOML, Markdown and plain text.
   - XML manifest state should show Android permissions/application/activity/launcher intent filter and `Text` / `Merged Manifest` controls.
   - Kotlin state should show package/imports, documentation comments, data classes, types, function signatures, strings, annotations and language keywords.
   - Top-right diagnostics counters are sample UI values until a real analyzer is connected.

6. **Right tool-window rail — about 35 px**
   - Notifications, Gradle, Device Manager, Services and Chat icons.
   - Each icon opens a named tool-window panel rather than being decorative only.

7. **Status bar — about 24 px**
   - Project/source breadcrumb, current filename, caret position, `CRLF`, `UTF-8`, and indentation count.
   - Keep status text clipped cleanly at narrow desktop widths.

### 2.2 Color and contrast system

Use CSS custom properties rather than hard-coded colors scattered across components:

- Main editor background: near `#191a1c`.
- Panel/background layers: near `#202124` and `#252629`.
- Default divider: near `#383a3f`.
- Strong divider: near `#4c5058` or brighter in high-contrast mode.
- Selection: deep blue with a clear edge (`#18477a` / `#4c9aff`).
- Syntax colors: muted green for comments and many strings, lilac for keywords, light blue for types, gold for annotations/tags, and orange/gold for numeric literals.
- Selected/hover/focus states must not rely on color alone: include borders, background shifts or outline changes.

The **High-contrast edges** setting increases separator brightness, selected-tab visibility and keyboard focus contrast. The default remains close to the screenshots; contrast mode is switchable in Settings.

## 3. Logo and icon plan

### 3.1 Local vector assets included in this delivery

- `assets/folder-outline.svg`: custom blue outlined folder with no interior fill. The transparent interior keeps the dark editor background visible through it.
- `assets/folder-outline-vector.xml`: Android VectorDrawable equivalent in case the folder shape is reused inside an Android app.
- `assets/android-studio-mark.svg`: compact vector mark used for the app header/favicon.
- `assets/kotlin-mark.svg`: small geometric Kotlin-colored mark for Kotlin source tabs.
- `assets/gradle-mark.svg`: small vector mark for Gradle Scripts and the right Gradle tool rail.
- Toolbar/tool-window symbols are local inline SVG paths from a single hidden SVG sprite in `index.html`.

SVG is preferred to PNG for this UI because it stays crisp at 1×/2× display density and can be styled consistently. The requested folder asset is independent of the Kotlin/Gradle brand marks.

### 3.2 Brand-use note and references

These marks are included for reproducing a reference interface in a prototype. Before public release, review each brand's rules and use approved official assets without recoloring or altering them where required. Do not present a custom-drawn mark as an official logo. If an asset is replaced, retain its local filename so the UI code does not need to change.

- Kotlin brand assets: https://kotlinlang.org/docs/kotlin-logo.html
- Kotlin Foundation logo guidance: https://kotlinfoundation.org/guidelines/
- Gradle logo reference: https://commons.wikimedia.org/wiki/File:Gradle_logo.svg
- Android Studio logo information: https://android-developers.googleblog.com/2023/05/redesigning-the-android-studio-logo.html

## 4. Interaction plan

### Included in the prototype

- Expand/collapse project tree nodes and bulk expand/collapse buttons.
- Open files from the tree and click between open editor tabs.
- Close tabs while keeping at least one open.
- Draggable project-pane divider; keyboard left/right support when the divider has focus.
- Global search for known sample filenames and UI actions (`Ctrl+P` / `Cmd+P`).
- Toolbar menus for project, branch, device profile, run configuration and overflow actions.
- Settings popover with high-contrast, compact-tree and optional overview-strip switches.
- Tool-window rail selection opens a matching bottom panel.
- Build/Run/Debug/Sync controls provide explicit preview-only feedback, not fabricated success.
- Text/Merged Manifest tabs switch active state; the prototype explains that merged output is not generated.

### Not included in this front-end-only prototype

- Parsing arbitrary Android Studio project exports.
- Accessing a user's local folder directly from the browser without an explicit upload/picker workflow.
- Running Gradle, `kotlinc`, Android SDK tools, an emulator, or a real debugger.
- Producing an APK/AAB, syncing repositories, committing to Git, or reporting real diagnostics.
- Android Studio plugin APIs or exact pixel-perfect rendering of every IDE build/version.

These require separate engineering work and must not be implied by the visual interface.

## 5. Recommended production architecture

Keep the display shell separate from any runner/backend:

- **UI layer:** reusable `TopBar`, `ToolRail`, `ProjectTree`, `EditorTabs`, `CodeEditor`, `BottomToolWindow`, `StatusBar`, `SearchOverlay`, and `SettingsPopover` components.
- **Workspace state:** current project label, active file, opened tabs, expanded tree nodes, selected tool window, theme/contrast settings and caret position.
- **Project-provider boundary:** a future service supplies tree nodes and file contents. The current sample objects are static fixtures.
- **Editor boundary:** a production editor should use a mature syntax-highlighting editor engine (for example Monaco or CodeMirror) once dependency policy and offline requirements are decided. Keep the plain HTML implementation available for a no-dependency preview.
- **Build-runner boundary:** a backend or local companion service receives a project archive, validates/unpacks it in a sandbox, runs permitted Gradle tasks, streams logs and returns artifact metadata. The browser must not receive arbitrary shell access.
- **Device boundary:** a separate emulator/remote-device stream integration; never display a successful launch without a confirmed response from the runner/device.

For multi-user hosting, isolate each build in its own workspace, apply storage quotas and task timeouts, restrict network access, validate archives against path traversal, and delete temporary project files according to a documented retention policy.

## 6. Suggested implementation phases

### Phase A — Reference capture and layout lock

- Record target viewport sizes and compare both screenshot states.
- Create a component map and a color/spacing token sheet.
- Confirm all visible labels, selected states, open tabs and tree hierarchy.
- **Acceptance:** both screenshot states can be represented without adding unrelated panels.

### Phase B — Static shell and geometry

- Implement top bar, tool rails, panel widths, resizer, editor frame, bottom tabs and status bar.
- Establish borders at each panel edge and preserve the compact IDE density.
- **Acceptance:** no overlapping controls at 1366×768; project/editor divider works; all panels have clear separation.

### Phase C — Logo and syntax presentation

- Add local SVG folder, Gradle, Kotlin and app marks.
- Add file-type icons and syntax-token classes for each shown language.
- Add line numbers, selected line, breadcrumbs and diagnostics indicators.
- **Acceptance:** manifest and Kotlin tabs read as source editors, not a generic textarea mockup.

### Phase D — Interaction states

- Add expandable tree nodes, tab switching/closing, search, settings, tool windows and responsive behavior.
- Add keyboard focus outlines and the high-contrast theme switch.
- **Acceptance:** every visible button either changes a UI state, opens a menu/panel, or clearly says the underlying service is not connected.

### Phase E — Real project source integration

- Add an explicit project-open workflow (folder picker where supported, or ZIP upload).
- Validate and extract archives safely on a backend or controlled local service.
- Populate the project tree from the real filesystem and open selected-file content.
- **Acceptance:** tree entries and editor content share one source of truth; missing files and changed files are handled accurately.

### Phase F — Real build and run integration

- Detect Gradle wrapper/build files and identify supported Android projects.
- Run jobs outside the browser in an isolated workspace with quotas, timeouts and log streaming.
- Return build status only when the process exits; return APK/AAB download metadata only when the file exists and passes validation.
- Connect a device/emulator launch only after artifact installation is confirmed.
- **Acceptance:** test success, compile errors, timeout, cancelled build, missing SDK and failed installation. The UI must distinguish each.

### Phase G — Quality verification and delivery

- Test wide desktop, narrow desktop and mobile sizes (mobile is an adapted experience, not the primary IDE target).
- Check keyboard navigation, reduced-motion preference, contrast and readable status-bar overflow.
- Validate no external library or remote network dependency is needed; the local bundled ZIP is fetched from the same local site origin.
- Test every menu interaction and inspect the browser console for errors.
- **Acceptance:** clean startup, no dependency install, all vector assets load offline, and no success claim can be triggered by a disconnected build button.

## 7. File map in this prototype

```text
AndroidStudioWebUI/
├── index.html                 # App shell, panels, tree, tabs and SVG icon sprite
├── styles.css                 # Dark theme tokens, borders, layout and contrast states
├── app.js                     # Sample files, syntax coloring and UI interactions
├── README.md                  # Run instructions and scope boundary
├── PLAN.md                    # This implementation roadmap
└── assets/
    ├── zip/Support Admin.zip  # Bundled initial project archive
    ├── android-studio-mark.svg
    ├── folder-outline.svg
    ├── folder-outline-vector.xml
    ├── gradle-mark.svg
    └── kotlin-mark.svg
```

## 8. Completion checklist

- [x] Dark IDE shell based on the supplied screenshots.
- [x] Project title, branch, device selector and run configuration controls.
- [x] Main menu/hamburger, search, settings, account and overflow controls.
- [x] Build, play/run, debug and sync icons.
- [x] Blue transparent-interior folder SVG and separate Kotlin/Gradle marks.
- [x] Project/Gradle tree, file icons and selected row.
- [x] Kotlin/XML syntax coloring, line numbers, breadcrumbs and editor tabs.
- [x] Text and Merged Manifest tabs, diagnostics counters and status bar.
- [x] High-contrast edge switch, compact rows, search and resizable project pane.
- [x] Clear wording that real build/run/Gradle functions are not connected.
- [x] Browser-side ZIP import, ZIP-derived project tree, editable text files, IndexedDB auto-save/restore and ZIP export.
- [ ] Direct arbitrary filesystem folder access, actual Gradle builds and device execution — future backend phases.


## Implemented ZIP workspace extension

- Bundled sample archive: `assets/zip/Support Admin.zip`.
- The top-right three-dot menu contains **Import ZIP…**, **Open bundled Support Admin.zip**, **Export current project ZIP…**, Terminal, Build and Problems.
- Import replaces the prior sample editor tabs and tree with the selected ZIP's entries, then opens the first editable source/text file.
- The project tree is generated from archive paths. Text/source files are editable directly in the code editor; binary files remain preserved but are not shown as editable source.
- Edits update the in-memory ZIP entry and are debounced into IndexedDB. The saved workspace is restored on the next visit to the same site origin/browser profile. It is local browser storage, not cloud sync, and can be removed by clearing site data.
- Export writes every current entry, including unedited binary assets, into a downloadable ZIP. The ZIP writer uses stored entries (no compression) to avoid an external dependency.
- ZIP support currently targets standard ZIP archives using stored or Deflate compression and modern Chromium `DecompressionStream('deflate-raw')`. ZIP64, encrypted archives, unsupported compression methods, and extremely large archives are not supported.
- Run the folder from a local server (for example `python -m http.server 8000`) so the bundled archive can be fetched. Direct `file://` opening may block the bundled archive fetch; the Import ZIP file picker remains available.


## GitHub Actions APK build integration (added)

- Added `.github/workflows/build_apk.yml` as a workflow template for `MAYURESH-300/APK-Creator-with-Oracle`.
- The current workflow file is kept exactly as supplied by the user. It runs `./gradlew assembleDebug` and uploads the Debug APK artifact only.
- The bridge dispatches the workflow against a temporary branch containing `workspace/project.zip`; it passes no dispatch inputs because the selected workflow defines none.
- Run/Build now sends the current workspace ZIP to a Node.js server-side bridge. The bridge keeps the GitHub token in `.env`, uploads the ZIP to a temporary branch, dispatches the Actions workflow, polls run/job state, fetches completed logs, and proxies APK artifact downloads.
- GitHub Actions remains the build runner, but the website requires a trusted Node-capable host for the bridge. GitHub Pages alone cannot securely perform the upload/dispatch/download cycle. See `ACTIONS_BUILD_SETUP.md` for deployment and token permissions.
