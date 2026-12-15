# Changelog

All notable changes to this project are documented in this file.
The format follows Keep a Changelog and the project uses semantic versioning.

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
