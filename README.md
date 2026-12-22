# Refyn-Studio 1.3.1

Refyn-Studio is a Chrome extension that detects upload fields and common file requirements. Validate an existing website selection or choose a file in the side panel. For local images, resize, compress, convert to JPEG, PNG or WebP, then preview, revalidate and download a new copy. File inspection and image processing run in your browser.

## Setup

Use Node.js 20 LTS or later and Chrome or Brave with Manifest V3 side panel support (Chromium 116 or later).

```sh
npm install
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, and select the project's **dist** directory. Reload any website tabs that were already open.

Run `npm run dev` for a development build that watches files and rebuilds `dist`. After changes, reload the extension in Chrome and refresh the website tab. Stop the watcher with Ctrl+C.

## Use

1. Click a website’s **Refyn-Studio** indicator or open the side panel from the extension popup.
2. Select an upload field and review its detected requirements. Use **Edit requirements** to apply your own constraints.
3. Choose a file locally or in the website field and review File Status.
4. To edit an image, open Image Editor, choose a local image, enter optional dimensions, select an output format, and apply any configured size target. Preview and download the result, then select the downloaded copy on the website.

## Architecture

The popup and side panel use React, Lucide React and Tailwind CSS. Vite builds these entry points alongside the Manifest V3 background worker and content script. `src/content` contains detection, `src/background` routes indicator clicks, and `src/services` handles validation and browser Canvas processing. Chrome Storage retains compatible default preferences. Draft files and editor settings stay in the active upload document for the lifetime of their field.

**Fix & Apply** prepares a local or website-selected image and places it in the selected upload field after validation. On a multi-file field it replaces the first file and preserves the rest. Review the image before submitting the form yourself. Use **×** to close the panel, or use the browser’s close control if prompted.

## Limits

Detection covers standard file inputs in the light DOM of accessible HTTP and HTTPS documents, including supported frames. Functional testing is not claimed. Detection is limited to standard file inputs. Requirement parsing relies on English-language heuristics. Image processing is subject to browser-based canvas and memory constraints. Some websites may ignore synthetic input and change events or clear the file. Image inspection and transfer are limited to 32 MiB. Processing is limited to 8,192 pixels per edge and 24 megapixels. If a field changes during processing, the user must review it and retry.

## Current Version

1.3.1
