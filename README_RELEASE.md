# Refyn Studio 1.1.0 — Upload Experience

This minor release adds two core features, bringing the total to ten.

Refyn Studio 1.0.0 detected standard website upload fields, inferred common file requirements and validated selected files. Its local image tools could resize, compress, convert, preview and download an image. To upload the prepared image, you had to download it and select it manually on the website. Closing the side panel required the browser control.

- **Side Panel Close Control.** The **×** in the side panel header closes the panel when the browser supports the close API. Otherwise, the panel directs you to the browser’s own close control.
- **Direct File Upload/Apply.** **Fix & Apply** prepares a local or website-selected image, validates it against the configured requirements and places it in the selected website field. It can resize, compress and convert images and center-crops when both dimensions are fixed and the aspect ratio differs. It replaces the first file in a multi-file field and preserves the remaining files. Review the selection and submit the form yourself.

The manual **Prepare image** workflow remains available for previewing and downloading a local image. When **Fix & Apply** produces a candidate, you can also download it for manual selection.

Detection covers standard file inputs in the top-level light DOM on HTTP and HTTPS pages. Some sites ignore synthetic input and change events or clear the file. Automatic output is limited to JPEG, PNG and WebP, and some combinations of size and dimension requirements are impossible. Image inspection and transfer are limited to 32 MiB. Processing is limited to 8,192 pixels per edge and 24 megapixels.

To upgrade the renamed 1.0.0 source project, follow [README_INSTALLATION.md](README_INSTALLATION.md). Rebuild, reload the extension and refresh the website tabs.
