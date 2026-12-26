# Changelog

All notable changes to Smart Cutter will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-26

Initial public release of Smart Cutter.

### Added
- **Rectangular cropping:** precise selection with corner and edge handles (`Shift` aspect ratio, `Alt`/`Ctrl` center resize, `Space` reposition while drawing, arrow key nudging), scrubbable numeric inputs with slider popovers, and a quick **Clear** button on the options bar.
- **Multiple numbered areas:** create, select, reorder, and export multiple crop areas from the same image with an export carousel preview.
- **Batch export and saved areas:** open multiple images at once, keep the active selection across images, export the same area on all open images, and save or load multi-area presets (built-in library and JSON).
- **Sprite Grid tool (`G`):** slice by cell size or columns and rows with margin, spacing, offset (`DX`/`DY`), live viewport-culled grid preview, skip empty cells, safe cell limit (`10,000` cells), and automatic subfolder export.
- **Tight Trim tool (`T`):** detect visible bounds using an alpha threshold, optional margin, and optional JSON coordinates export.
- **Lossless Rust processing:** all crops, 90-degree rotations, horizontal and vertical flips, and exports run in Rust directly from the original file without overwriting source files.
- **Input and output formats:** PNG, JPEG, WebP, BMP, TIFF, GIF (first frame), and ICO input with EXIF orientation support; PNG (lossless), WebP (lossless), and JPEG (configurable quality) output with customizable filename templates.
- **Clipboard and OS integration:** paste image files or images from clipboard (`Ctrl+V`), copy the active crop with transparency (`Ctrl+C`), and open images with Smart Cutter from the OS.
- **Viewing and Preferences (`Ctrl+,`):** Light, Dark, and System themes; English and Portuguese (Brazil) localization; adjustable UI scale (85% to 135%); resizable panels; smooth mipmap downscaling; Pixel Art mode; read-only shortcut reference (`F1`); async export progress bar with atomic cancellation; and unsaved-changes close queue.
