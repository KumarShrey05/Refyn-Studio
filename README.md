# Refyn-Studio 1.5.0

Refyn Studio is a Chrome extension that detects upload fields and common file requirements. Validate an existing website selection or choose a file in the side panel. For local images, crop, rotate, resize, compress, convert to JPEG, PNG or WebP, then compare Before and After, revalidate and download a new copy. For PDFs, perform compression, merging, splitting, page management, image-to-PDF conversion, and PDF-to-image export. Filename Doctor prepares a website-compatible name. Use the website and appearance controls in the popup or side panel. File inspection and image/PDF processing run in your browser.

## Setup

Use Node.js 20.16 or later and Chrome or Brave with Manifest V3 side panel support (Chromium 116 or later).

```sh
npm install
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, and select the project's **dist** directory. Reload any website tabs that were already open.

Run `npm run dev` for a development build that watches files and rebuilds `dist`. After changes, reload the extension in Chrome and refresh the website tab. Stop the watcher with Ctrl+C.

## Use

1. Click a website’s **Refyn Studio** indicator or open the side panel from the extension popup.
2. Select an upload field and review its detected requirements. Use **Edit requirements** to apply your own constraints.
3. Choose a file locally or in the website field and review File Status.
4. Choose a local image and open **Image Editor**. Use the side-by-side rotation buttons if needed, then expand **Crop Image**. Use **Apply Crop** to commit a selection to the draft. Undo, Redo and Reset manage committed crop and orientation. Review Before and After. Download the prepared copy or use **Fix & Apply** to place the validated image in the selected field.
5. Choose a PDF or image and open **PDF Editor** for a PDF, or expand **Image to PDF** within Image Editor for a local image. Prepare a result, select the intended output if there are several, and download it or use **Fix & Apply**. Document processing stays in the browser.

**Fix & Apply** prepares a local or website-selected image and places it in the selected upload field after validation. On a multi-file field it replaces the first file and preserves the rest. Review the image before submitting the form yourself. Use **×** to close the panel, or use the browser’s close control if prompted.

## Architecture

The popup and side panel use React, Lucide React and Tailwind CSS. Vite builds these entry points alongside the Manifest V3 background worker and content script. `src/content` contains detection, `src/background` routes indicator clicks, and `src/services` handles validation, browser Canvas processing, and PDF manipulation using `pdf-lib` and `pdfjs-dist`. Chrome Storage retains compatible default preferences. Draft files and editor settings stay in the active upload document for the lifetime of their field.

## Limits

Detection covers standard file inputs in the light DOM of accessible HTTP and HTTPS documents, including supported frames. Upload Criteria combines the HTML accept list, explicit field or form instructions, and scoped upload help. Final Check inspects the encoded output before the selected field is changed. Websites can enforce extra rules. Website selections expose only the first file’s metadata for validation. File sizes use decimal KB/MB unless the site explicitly uses KiB/MiB. Functional testing is not claimed.

Image inspection is capped at 32 MiB. Processing also limits dimensions to 8,192 pixels per edge and 24 megapixels. Conversion exports a static image and drops metadata. PNG cannot use a lossy quality setting to hit a byte range. Some sites clear or ignore synthetic file selections. Use the download option and select the image manually on those sites.

## Current Version

1.5.0
