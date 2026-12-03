# Batch Source Folder Drag-and-Drop Design

## Goal

Let users start batch video setup by dropping one source folder onto the batch workflow, while preserving the existing folder inspection, path ownership, and processing behavior.

## User flow

1. When no batch is loaded, the batch panel's empty state acts as a drop target and highlights while a folder is dragged over it.
2. The user drops one source folder. The existing **Choose video folder** action remains available as an alternative.
3. The app checks FFmpeg and FFprobe, inspects supported videos directly in the dropped folder, and presents the same batch setup and default output folder as the folder-picker flow.
4. Invalid drops show an inline workflow error. The user may then choose a folder or try another drop.
5. Once a batch is loaded, the drop target is not shown, matching the single-video flow, which accepts drops only before a video is selected. The existing **Choose another folder** action remains available.

## Drop behavior

- Accept exactly one source folder; do not accept the output folder through drag-and-drop.
- Preserve the current non-recursive scan: only supported video files directly inside the folder are inspected.
- Preserve existing behavior for empty folders, unreadable videos, default output naming, batch readiness, and processing.
- Reject files, multiple dropped items, invalid paths, and paths that are not directories with clear inline errors. Do not silently ignore unsupported drops.
- Keep absolute filesystem paths in the main process. Do not expose folder paths or unrestricted filesystem access to the renderer.

## Architecture and data flow

- Add a typed preload API for inspecting a dropped source folder. It obtains the dropped item's path with Electron `webUtils.getPathForFile` and passes that path to a dedicated IPC handler.
- The main-process handler authorizes the sender, validates that the path is absolute and refers to a directory, checks media-tool availability, then inspects and registers the batch.
- Share the folder inspection/registration routine between the existing folder picker and the new drop handler, so both flows return the same `BatchInspection`, default output directory, and main-process path registry entries.
- The renderer drop handler accepts one dropped item, calls the preload API, and feeds the returned inspection into the existing batch setup state. Existing picker errors continue through the same workflow error display.
- Before relying on the path bridge, verify in the packaged/development Electron environment on Windows that a native dropped directory is represented by a `File` for which `webUtils.getPathForFile` returns the original absolute directory path. If this assumption fails, do not expose Node filesystem APIs to the renderer; revise the acquisition approach before shipping.

## Alternatives considered

1. **Electron path bridge to main (recommended):** Follows the existing single-video drop pattern and keeps file discovery and path registration in the main process. It depends on confirming Electron exposes the dropped directory path on Windows.
2. **Enumerate directory entries in the renderer:** Avoids passing a directory path, but adds recursive traversal and file-list transfer, may expose a synthetic relative tree rather than the original folder, and does not fit the current main-process source-path registry or top-level-only scan.

## Validation

- Verify the drop target is present only when no batch is loaded and that drag-over feedback is visible.
- Verify one valid folder follows the same setup/default-output flow as the folder picker.
- Verify multiple items, regular files, invalid paths, and non-directory paths produce clear errors without replacing workflow state.
- Verify scanning remains top-level only and absolute paths remain in the main process.
- Manually test dragging a real folder from Windows Explorer into the Electron app, including an empty folder and a folder with nested content only.

## Existing implementation context

The batch panel currently offers **Choose video folder** and renders an empty state when no batch is loaded. `useBatchVideoWorkflow.chooseVideoFolder` receives a `BatchInspection` from the typed preload bridge and initializes default selections and output. The main process's `video:choose-folder` handler calls `inspectVideoFolder`, registers video paths and default output directories, and stores batch state. The single-video panel already supports file drops in its empty state through a preload `webUtils.getPathForFile` bridge; the batch drop should follow its user-facing availability and inline-error conventions without moving folder inspection into the renderer.

## Success criteria

- A user can drop one supported source folder to initialize batch setup without using the folder picker.
- The dropped-folder flow behaves like the existing picker after path acquisition, including media checks, root-level inspection, default output, and review.
- Only the empty batch state accepts a drop; loaded batch state is not silently replaced.
- Invalid drops are surfaced clearly, and no filesystem paths are exposed to renderer code.
- Native directory path acquisition is verified on Windows before shipping.
