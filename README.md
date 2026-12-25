# Refyn-Studio 1.4.0

Refyn Studio is a Chrome extension that detects upload fields and common file requirements. Validate an existing website selection or choose a file in the side panel. For local images, crop, rotate, resize, compress, convert to JPEG, PNG or WebP, then compare Before and After, revalidate and download a new copy. Filename Doctor prepares a website-compatible name. Use the website and appearance controls in the popup or side panel. File inspection and image processing run in your browser.

## Installation

1. Ensure you have Node.js 20 LTS or later installed.
2. Clone the repository and run `npm install`.
3. Run `npm run build` to generate the `dist` directory.
4. Open `chrome://extensions` in your browser.
5. Enable **Developer mode**.
6. Click **Load unpacked** and select the `dist` directory.
7. Reload any open website tabs to initialize the extension.

## Usage

1. Click a website’s **Refyn Studio** indicator or open the side panel from the extension popup.
2. Select an upload field and review its detected requirements. Use **Edit requirements** to apply your own constraints.
3. Choose a file locally or in the website field and review File Status.
4. Choose a local image and open **Image Editor**. Use the side-by-side rotation buttons if needed, then expand **Crop Image**. Use **Apply Crop** to commit a selection to the draft. Undo, Redo and Reset manage committed crop and orientation. Review Before and After. Download the prepared copy or use **Fix & Apply** to place the validated image in the selected field.

## Architecture

The popup and side panel use React, Lucide React and Tailwind CSS. Vite builds these entry points alongside the Manifest V3 background worker and content script. `src/content` contains detection, `src/background` routes indicator clicks, and `src/services` handles validation and browser Canvas processing. Chrome Storage retains compatible default preferences. Draft files and editor settings stay in the active upload document for the lifetime of their field.

Chrome provides the default extension icon. To add owner-supplied icons, place them in `public/icons` and reference them in the root `manifest.json` under `icons` and optionally `action.default_icon`.

## Supported Functionality

- Detection of standard file inputs in the light DOM of accessible HTTP and HTTPS documents.
- Upload Criteria combining HTML accept lists, explicit field instructions, and scoped upload help.
- Final Check inspection of encoded output before field assignment.
- Image processing including cropping, rotation, resizing, and format conversion.

## Known Limitations

Functional testing is not claimed. Detection is limited to standard file inputs. Requirement parsing relies on English-language heuristics. Websites can enforce extra rules. Website selections expose only the first file’s metadata for validation. File sizes use decimal KB/MB unless the site explicitly uses KiB/MiB. Image inspection is capped at 32 MiB. Processing limits dimensions to 8,192 pixels per edge and 24 megapixels. Conversion exports a static image and drops metadata. PNG cannot use a lossy quality setting to hit a byte range. Some sites clear or ignore synthetic file selections; use the download option and select the image manually on those sites.

## Current Version

1.4.0
