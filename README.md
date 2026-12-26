<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" alt="Smart Cutter" width="96" height="96" />
</p>

<h1 align="center">Smart Cutter</h1>

<p align="center">
  A fast, offline, lossless desktop application for cropping and exporting already edited images.
</p>

<p align="center">
  <em>Built for the final step of your workflow: open, crop, and export in seconds without modifying the original file.</em>
</p>

---

<!-- [TODO: capture and add the main app screenshot at assets/screenshots/main-dark.png] -->
<p align="center">
  <img src="assets/screenshots/main-dark.png" alt="Smart Cutter main interface in dark theme" width="820" />
</p>

## Why Smart Cutter?

Full image editors are great for drawing and retouching, but slow when you only need to crop multiple regions, slice a sprite sheet, trim transparent margins, or repeat the same crop across a batch of images.

**Smart Cutter** focuses exclusively on **cropping and exporting**:

- **Original file untouched:** source files are never overwritten. Existing files in the output folder receive an automatic numeric suffix (`_001`, `_002`, and so on).
- **Rust processing:** the canvas is used strictly for visual preview. Every crop, 90-degree rotation, flip, and export is computed in Rust directly from the original file.
- **Offline and lightweight:** built with Tauri 2, React, TypeScript, and Rust.

## Features

### Cropping and areas
- **Precise rectangular selection:** corner and edge handles (`Shift` keeps aspect ratio, `Alt`/`Ctrl` resizes from the center, `Space` repositions while drawing, arrow keys nudge by 1 px or 10 px with `Shift`), plus scrubbable numeric inputs for `X`, `Y`, width, and height.
- **Multiple numbered crops (`+ Area`):** define multiple crop regions on the same image, inspect every slice in the export carousel preview, and export all of them at once.
- **Saved areas and JSON:** store multi-area sets in the built-in library (`Edit > Saved areas`) or as JSON files. When applying an area to an image of a different size, choose between keeping exact pixels or scaling proportionally, including across a batch.
- **Keep area and batch export:** open multiple images at once, reorder thumbnails, keep the active selection when switching images, and export all open images while respecting each image's own rotation and flip state.
- **Undo and redo (`Ctrl+Z` / `Ctrl+Y`):** full history for creating, moving, adding, and deleting crop areas.

### Specialized tools
- **Sprite Grid (`G`):** slice by cell size or columns and rows, with margin, spacing, offset (`DX`/`DY`), live grid preview, non-exact division warning, skip empty cells with real file count preview, and automatic subfolder export.
- **Tight Trim (`T`):** automatically detects visible image bounds with an alpha threshold, optional margin, and optional JSON export of original coordinates.

### Speed and viewing
- **Flexible input:** drag and drop multiple files, open via dialog (`Ctrl+O`), paste from clipboard (`Ctrl+V`), and **Open with Smart Cutter** from the OS context menu.
- **Fast output:** export with live Rust preview (`Ctrl+E`), quick export with last settings (`Ctrl+Shift+E`), repeat last crop (`Ctrl+R`), and copy the active crop directly to the clipboard (`Ctrl+C`).
- **Supported formats:**
  - **Input:** PNG, JPEG, WebP, BMP, TIFF, GIF (first frame), and ICO, with automatic EXIF orientation handling.
  - **Output:** PNG (lossless), WebP (lossless), and JPEG (configurable quality with lossy warning).
- **Filename templates:** combine free text with `{name}`, `{index}`, `{row}`, `{col}`, `{width}`, and `{height}`. Multi-file batches always include an index.
- **Viewing and Preferences (`Ctrl+,`):** Light, Dark, and System themes; English, Portuguese (Brazil), and System languages; configurable transparency background; adjustable interface size (85% to 135%); resizable panels; pixel art mode (`View > Pixel art mode`); and a read-only shortcut reference (`Help > Shortcuts`, `F1`).

<!-- [TODO: capture and add extra screenshots in assets/screenshots/] -->
<!--
<p align="center">
  <img src="assets/screenshots/main-light.png" alt="Light theme" width="48%" />
  <img src="assets/screenshots/export-carousel.png" alt="Export dialog with carousel preview" width="48%" />
</p>
-->

## Download and installation

Download the installer for your platform from the Releases page:

- [GitHub Releases](https://github.com/DavidEricson00/SmartCutter/releases)
- **Linux:** `.AppImage` and `.deb`
- **Windows:** `.exe` (NSIS) and `.msi` *(unsigned builds may trigger a Windows SmartScreen warning)*

> **Status:** version `0.1.0` initial public release. Linux and Windows installers are built automatically via GitHub Actions.

## Building from source

### Prerequisites
- **Node.js** 22+ and `npm`
- **Rust** (stable toolchain via `rustup`)
- **Linux (Debian/Ubuntu):**
  ```bash
  sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev libxdo-dev libssl-dev patchelf
  ```
- **Windows:** Microsoft C++ Build Tools and WebView2 (pre-installed on Windows 10/11).

### Development and tests
```bash
git clone https://github.com/DavidEricson00/SmartCutter.git
cd SmartCutter
npm install

# Run the app in development mode
npm run tauri dev

# Run frontend tests (Vitest)
npm test

# Run Rust core tests
cd src-tauri && cargo test

# Build installers locally
npm run tauri build
```

## Project structure

```text
SmartCutter/
├── assets/                 # Vector icon source and screenshots
├── src/                    # Frontend (React + TypeScript + Konva + Zustand)
│   ├── canvas/             # Viewport, zoom, pan, and rectangular selection
│   ├── components/         # Scrubbable numeric inputs and themed Select
│   ├── i18n/               # Translation files (en and pt-BR)
│   ├── panels/             # Menus, toolbars, thumbnails, and modals
│   ├── store/              # Global state, preferences, and layout sizes
│   └── tools/              # Rectangle and sprite grid math
├── src-tauri/              # Native core (Rust + Tauri 2)
│   ├── icons/              # Application icons
│   └── src/
│       ├── clipboard.rs    # OS clipboard (file list and RGBA image)
│       ├── export/         # Cropping, formats (PNG/WebP/JPEG), and naming
│       ├── formats/        # File inspection and EXIF orientation
│       ├── sprite/         # Sprite sheet layout and export
│       └── trim/           # Tight bounds calculation and export
└── .github/workflows/      # CI build, tests, and draft release on v* tags
```

## AI transparency

All source code in this project was written by AI (**Antigravity**).

My role in the project was engineer and tester: I came up with the initial idea, defined the requirements and scope, wrote and refined the prompts, tested the application, identified bugs, gave critical feedback, and decided what stayed, what was simplified, and what was removed.

## Contributing

This project is free software. Anyone may use, modify, adapt, fork, and redistribute it for any purpose, including commercial use, under the terms of the MIT License. Contributions and forks are welcome.

1. Fork the repository and create a branch for your change (`git checkout -b fix/my-fix` or `feat/my-improvement`).
2. Keep the project focused: Smart Cutter is a cropping and exporting tool, not a full image editor.
3. Keep all export processing in Rust directly from the original file, and never overwrite existing files.
4. Run all tests before opening a Pull Request:
   ```bash
   npm test && npm run build && (cd src-tauri && cargo test)
   ```
5. Open a Pull Request describing the change, how to test it, and include screenshots for any UI updates.

## License

Licensed under the **MIT License**. Anyone can use, copy, modify, merge, publish, distribute, sublicense, and sell copies of the software, as long as the copyright notice and license notice are preserved. See [LICENSE](LICENSE) for the full text.
