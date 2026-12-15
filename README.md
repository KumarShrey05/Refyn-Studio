# Refyn-Studio 1.1.0

Refyn Studio is a Chrome extension that detects upload fields and common file requirements. Validate an existing website selection or choose a file in the side panel. For local images, resize, compress, convert to JPEG, PNG or WebP, then preview, revalidate and download a new copy. File inspection and image processing run in your browser.

## Setup

Use Node.js 20 LTS or later and Chrome or Brave with Manifest V3 side panel support (Chromium 116 or later).

```sh
npm install
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, and select the project's **dist** directory. Reload any website tabs that were already open.

Run `npm run dev` for a development build that watches files and rebuilds `dist`. After changes, reload the extension in Chrome and refresh the website tab. Stop the watcher with Ctrl+C.

## Use

1. Click a website’s **Refyn Studio** indicator or open the side panel from the extension popup.
2. Select an upload field and review its detected requirements. Use **Edit requirements** to apply your own constraints.
3. Choose a file locally or in the website field and review the validation results.
4. To edit an image, choose it locally, enter optional dimensions, select an output format, and apply any configured size target. Preview and download the result, or use **Fix & Apply** to replace the file directly in the website field.

## Architecture

The popup and side panel use React, Lucide React and Tailwind CSS. Vite builds these entry points alongside the Manifest V3 background worker and content script. `src/content` contains detection, `src/background` routes indicator clicks, and `src/services` handles validation and browser Canvas processing. Chrome Storage holds output format and aspect-ratio preferences.

## Known Limitations

- Functional testing is not claimed.
- Detection is limited to standard file inputs in the top-level DOM.
- Requirement parsing relies on English-language heuristics.
- Image processing is subject to browser-based canvas and memory constraints.
- Some websites may ignore synthetic input and change events or clear the file.
- Image inspection and transfer are limited to 32 MiB.
- Processing is limited to 8,192 pixels per edge and 24 megapixels.
