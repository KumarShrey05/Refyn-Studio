# Refyn-Studio 1.3.0

Refyn-Studio is a Chrome extension that detects upload fields and common file requirements on websites. It allows users to validate website selections, choose files locally, and prepare images by resizing, compressing, and converting them to JPEG, PNG, or WebP formats. All image inspection and processing occur locally within the browser.

## Problem Statement

Websites often have specific file requirements that are difficult to verify before uploading. Refyn-Studio provides a way to inspect these requirements and prepare images to meet them, ensuring compatibility before the upload process begins.

## Features

- Detection of standard file upload fields in top-level documents and iframes.
- Parsing of file requirements based on HTML attributes and nearby text.
- Local image processing: resizing, compression, and format conversion.
- Validation of images against detected requirements.
- Direct replacement of files in website upload fields with safe verification.
- Side panel interface for managing selections and processing.
- Constraint solver for file size, format, dimension, and aspect-ratio requirements.
- Conflict detection for contradictory requirements.
- Upload preflight checks for final file validation.
- Upload Doctor for explaining validation failures.
- Requirement Lens for surfacing source evidence and unconfirmed guidance.
- Smart Resizing using proportional fit with padding options.

## Technology Stack

- **Framework:** React 18.3.1
- **Styling:** Tailwind CSS 3.4.17, Autoprefixer 10.4.21
- **Build Tool:** Vite 6.4.1
- **Icons:** Lucide React 0.468.0

## Architecture Overview

Refyn-Studio uses a Manifest V3 architecture. The popup and side panel are built with React. A background service worker manages extension state, while content scripts handle field detection and file injection within the DOM. Browser storage is used to persist user preferences and session data.

## Installation and Build

1. Ensure Node.js 20 LTS or later is installed.
2. Install dependencies: `npm install`
3. Build the project: `npm run build`

## Chrome Extension Loading

1. Open `chrome://extensions` in your browser.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select the `dist` directory from the project folder.
5. Reload any active website tabs to initialize the extension.

## Usage

1. Click the Refyn-Studio indicator on a website or open the side panel via the extension popup.
2. Select an upload field to view its detected requirements.
3. Choose a file locally or from the website field.
4. Configure image settings (dimensions, format) if needed.
5. Use **Fix & Apply** to process the image and replace the file in the website input.

## Supported Functionality

- Supported image formats: JPEG, PNG, WebP.
- Supported input types: Standard `<input type="file">` elements.

## Known Limitations

- Functional testing is not claimed.
- Detection is limited to standard file inputs.
- Requirement parsing relies on English-language heuristics.
- Image processing is subject to browser-based canvas and memory constraints.
- Some websites may ignore synthetic input and change events or clear the file.
- Image inspection and transfer are limited to 32 MiB.
- Processing is limited to 8,192 pixels per edge and 24 megapixels.
- If a field changes during processing, the user must review it and retry.

## Current Version

1.3.0
