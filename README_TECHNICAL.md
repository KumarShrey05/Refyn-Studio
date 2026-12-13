# Refyn Studio 1.1.0 technical notes

## Side panel and upload behavior

The side panel header calls `chrome.sidePanel.close({ windowId })`. If the method is unavailable or the call fails, the panel shows instructions for using the browser’s close control.

**Fix & Apply** captures the selected field and a snapshot of its file selection and detected requirements. It reads the website’s first file or uses the local selection, then processes and validates the candidate in the browser. The content script checks the document, target field and snapshot before assigning the candidate with `DataTransfer`. It preserves any files after the first and dispatches input and change events. The user submits the form.

The image tools use Canvas to resize and encode JPEG, PNG or WebP. Fixed width and height can require a centered crop. With flexible dimensions, the automatic workflow can try alternate scales to meet the byte requirement. The existing manual tools still support preview and download.

## Project files

| Path | Change | Purpose |
| --- | --- | --- |
| `manifest.json` | Replace | Declares version 1.1.0, Refyn Studio display names and the existing Manifest V3 entry points. |
| `package.json` | Replace | Declares the 1.1.0 version, the `refyn-studio` package name and the release’s build dependencies. |
| `vite.config.js` | Replace | Bundles the content script as a standalone classic script so its shared imports work under Manifest V3. Copies the extension manifest into the build. |
| `src/components/AppHeader.jsx` | Replace | Supports header actions for the side panel and shows Refyn Studio branding. |
| `src/content/index.js` | Replace | Keeps field detection and metadata inspection and routes the prepare/apply messages to the targeted input. |
| `src/services/images.js` | Replace | Retains local inspection and Canvas processing, supports a centered crop for exact dimensions and uses the Refyn Studio filename suffix. |
| `src/sidepanel/main.jsx` | Replace | Wires the panel header and Fix & Apply into field selection, local files and requirements. |
| `README.md` | Replace | Documents the 1.1.0 extension, setup, workflows and limits. |
| `src/content/applyFile.js` | Add | Checks field availability, snapshots the selection, assigns the prepared file and checks whether the page kept it. |
| `src/services/fileTransfer.js` | Add | Packs and unpacks file data for extension messaging with a 32 MiB limit. |
| `src/services/fixImage.js` | Add | Tries compatible image formats and sizes, validates the candidate and blocks assignment if configured requirements fail. |
| `src/sidepanel/FixApply.jsx` | Add | Coordinates the prepare/apply requests and shows progress, validation, errors and a download when available. |
| `src/sidepanel/PanelHeader.jsx` | Add | Adds the accessible close button and browser-control fallback. |

## Branding and packaging

Display names use Refyn Studio. The package name, content message prefix and generated filename suffix use `refyn-studio`. Messages match the renamed 1.0.0 popup, background and website hooks. Storage keys are preserved. The 13 project files follow the original destinations, with three separate delivery READMEs. Neither input archive supplies a lockfile, so installation generates one locally.

The schema-version-1 update manifest follows the supplied compatibility example and lists 16 operations, including three README additions. If the Automator’s configured project name differs, set it to Refyn-Studio. The standalone schema and executable were not supplied.

## Known limits

Detection covers standard file inputs in the top-level light DOM on HTTP and HTTPS pages. Sites can ignore or clear synthetic selections, enforce additional checks or require manual selection. Unsupported formats and impossible constraints block assignment. Inspection and transfer are limited to 32 MiB. Processing is limited to 8,192 pixels per edge and 24 megapixels. Conversion produces a static image and drops metadata. Closing from the header depends on the browser API.

## Validation results

All 13 original source-to-destination mappings were checked against the legacy ZIP, original installation instructions and renamed 1.0.0 baseline. Every migrated code or configuration file matches its legacy counterpart after reversing the branding substitutions. The update manifest was checked against the supplied example’s field and operation shapes, and all 16 operations were applied to a fresh baseline copy. The final ZIP was extracted and checked against the manifest. Automator parser execution was unavailable.

`npm install` and `npm run build` succeeded with Node.js 24.22.3, npm 11.19.1 and Vite 6.4.1. The source and built manifests report 1.1.0. The project has no automated test script.

A Chromium 156 harness ran the built side panel and content script with simulated extension APIs. It verified two-field targeting, conversion to a 60 × 40 JPEG, preservation of subsequent files, input and change events without form submission, one-byte-limit rejection without changing the website selection, manual image preview, a download control, the close API call and the fallback for an unavailable close method. The harness did not exercise the native Chrome or Brave side panel. The unpacked extension’s service worker did not start in the headless integration attempt.
