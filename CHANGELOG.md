# Changelog

All notable changes to this project are documented in this file.
The format follows Keep a Changelog and the project uses semantic versioning.

## [1.5.0] - 2026-12-26

### Added

- PDF Editor for handling PDF documents
- PDF compression, merging, and splitting capabilities
- PDF page management (reorder, remove, rotate, insert)
- Image to PDF conversion
- PDF to Image export
- PDF inspection for structure, size, and page details

### Improved

- Updated documentation for setup and usage
- Enhanced file handling for multi-file upload fields

### Changed

- Updated dependencies to include pdf-lib and pdfjs-dist
- Refined README structure and installation instructions

### Known limitations

- Image inspection capped at 32 MiB
- Processing limits of 8,192 pixels per edge and 24 megapixels
- Some websites may clear or ignore synthetic file selections
- PDF operations restricted for encrypted or complex unsupported documents

## [1.4.0] - 2026-12-22

### Added

- Image Editor with crop, rotate, and orientation correction tools
- Filename Doctor for website-compatible file naming
- Dark and light mode theme support
- Website toggle to enable or disable extension assistance per site
- Before-and-After image preview comparison
- Theme initialization script for consistent UI loading

### Improved

- Contextual requirement detection now scans adjacent form instructions, headings, and description lists
- Requirement parsing logic for better handling of structured website instructions
- Image Editor UI with improved layout and state management (Undo/Redo/Reset)
- Final check validation before field assignment

### Fixed

- Requirement detection scope boundaries to prevent cross-form instruction leakage
- Conflict resolution for mandatory format requirements
- Observer refresh logic to handle dynamic list edits

### Changed

- Renamed UI branding from 'Refyn-Studio' to 'Refyn Studio'
- Updated README and documentation to reflect new features and refined detection capabilities

### Known limitations

- Image inspection limited to 32 MiB
- Processing limited to 8,192 pixels per edge and 24 megapixels
- PNG format does not support lossy quality settings
- Complex merged-cell policy tables and ambiguous text may not be correctly parsed
- Some websites may clear or ignore synthetic file selections

## [1.3.1] - 2026-12-20

### Added

- Independent state management for local files, manual criteria, and editor settings per upload field
- Field-specific help and dynamic limit detection
- Final Check diagnostic display for upload validation

### Improved

- Requirement extraction and conflict detection logic
- JPEG MIME type alias handling
- Filename preservation for processed images
- Upload criteria and image editor UI now default to collapsed states

### Fixed

- Inconsistent JPEG alias handling
- Redundant navigation links in diagnostics
- Incorrect basename generation during Canvas output
- Requirement save acknowledgment visibility
- Native number input UI behavior

### Changed

- Refined Fix & Apply workflow to include revalidation and repeat-processing prevention
- Updated README documentation for setup and usage

### Removed

- Redundant Fix & Apply links within diagnostics

### Known limitations

- Cannot verify server-side acceptance or recover from site-controlled DOM changes
- Draft state is invalidated by page navigation, reload, or field recreation
- File size limit of 32 MiB and serialized draft budget of 64 MiB per document

## [1.3.0] - 2026-12-19

### Added

- Added webNavigation permission for improved frame support.
- Implemented frame-specific session storage to track document context.
- Added automated test suite via 'npm test'.
- Added visibility check to prevent file application on hidden tabs.

### Improved

- Enhanced file replacement logic with validation of the target field and document state.
- Improved reliability of file application by verifying the site's acceptance of the replacement.
- Refined instruction parsing in content scripts to exclude empty values.
- Updated background service to handle frame-specific side panel interactions.

### Changed

- Updated manifest to version 1.3.0.
- Modified content scripts to run in all frames.
- Updated background script to manage frame-specific storage and cleanup on tab removal.

### Known limitations

- Browser or website security restrictions may prevent direct file replacement; manual download and selection may be required.
- The extension cannot verify file acceptance if a website moves the file to a different node after the initial change event.

## [1.2.0] - 2026-12-18

### Added

- Constraint solver for validating file-size, format, dimension, and aspect-ratio requirements.
- Upload preflight check to verify final file bytes against requirements before assignment.
- Independent inline Refyn Studio indicator with shadow-DOM styling.
- Conflict detection for contradictory requirements.

### Improved

- Refined indicator placement logic to better support custom controls and dynamic field updates.
- Enhanced target resolution and snapshot verification during file assignment.

### Changed

- Updated internal file handling to integrate preflight and constraint validation.
- Refactored indicator rendering to use a dedicated service.

### Removed

- Legacy visibility-based indicator placement logic.

### Known limitations

- Detection is limited to standard file inputs in top-level documents; iframes and shadow roots are not supported.
- Processing is limited to 32 MiB, 8,192 pixels per edge, and 24 megapixels.

## [1.1.1] - 2026-12-18

### Added

- Added instance tracking to input fields to ensure reliable targeting during DOM updates.
- Added validation check after input events to detect if a website has cleared or replaced a file.

### Improved

- Enhanced field selection persistence across page updates and reordered elements.
- Improved reconciliation of live DOM elements when handling apply requests.

### Fixed

- Fixed an issue where target fields would revert to the first available input after an upload.
- Fixed race conditions where multiple field choices could conflict during in-flight operations.
- Fixed identification logic for recreated input fields to prevent stale targeting.

### Changed

- Updated internal dependency versions for @babel/core and related packages.

### Known limitations

- File detection is limited to standard inputs in the top-level document.
- Some websites may clear selections or ignore synthetic events used for file assignment.
- Retains existing 32 MiB transfer limit.

## [1.1.0] - 2026-12-13

### Added

- Fix & Apply feature for direct file injection into website upload fields
- Side panel close control with browser-fallback support
- New services for file transfer and automated image fixing
- New UI components for panel headers and Fix & Apply workflow

### Improved

- Image processing now supports centered cropping for exact dimension requirements
- Enhanced field detection and metadata inspection routing
- Streamlined build process for Manifest V3 compatibility

### Changed

- Renamed project to Refyn Studio
- Updated build configuration to bundle content scripts as standalone classic scripts
- Refactored side panel and popup headers for consistent branding

### Known limitations

- Detection limited to standard file inputs in the top-level light DOM
- Image inspection and transfer capped at 32 MiB
- Processing limited to 8,192 pixels per edge and 24 megapixels
- Websites may ignore synthetic file assignments or clear selections
- Conversion to static images drops original metadata

## [1.0.0] - 2026-12-09

### Added

- Requirement Detection: Automated parsing of website upload requirements via DOM analysis.
- Image Processing & Validation: Local tools for image metadata inspection, resizing, compression, and format conversion.
- User Interface: Browser extension dashboard and sidepanel workflow for requirement management.
- State Management: Background services for tab communication and persistent image preferences.
