use crate::export::{self, CropArea};
use crate::formats::{self, ImageInfo};
use arboard::{Clipboard, ImageData};
use image::{ImageFormat, RgbaImage};
use serde::Serialize;
use std::borrow::Cow;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

/// Persistent OS clipboard handle kept alive for the lifetime of the app.
///
/// On Linux (both X11 and Wayland), dropping `arboard::Clipboard` immediately closes
/// the selection server and erases anything copied by the app. Storing a single shared
/// handle in Tauri state ensures copied crops remain pasteable both inside Smart Cutter
/// and in external apps.
#[derive(Clone, Default)]
pub struct AppClipboard(pub Arc<Mutex<Option<Clipboard>>>);

impl AppClipboard {
    pub fn with_clipboard<T, F>(&self, f: F) -> Result<T, String>
    where
        F: FnOnce(&mut Clipboard) -> Result<T, String>,
    {
        let mut guard = self
            .0
            .lock()
            .map_err(|_| "Erro interno ao acessar área de transferência.".to_string())?;
        if guard.is_none() {
            let cb = Clipboard::new()
                .map_err(|e| format!("Erro ao acessar área de transferência: {e}"))?;
            *guard = Some(cb);
        }
        let cb = guard.as_mut().expect("clipboard initialized");
        f(cb)
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PasteClipboardResult {
    pub opened: Vec<ImageInfo>,
    pub failed: Vec<String>,
}

/// Decodes percent-encoded bytes (e.g. `%20`, `%C3%A9`) from a `file://` URI into a UTF-8 string.
fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let h1 = (bytes[i + 1] as char).to_digit(16);
            let h2 = (bytes[i + 2] as char).to_digit(16);
            if let (Some(a), Some(b)) = (h1, h2) {
                out.push(((a << 4) | b) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Parses clipboard text that may contain `text/uri-list`, GNOME copied-files (`copy\nfile:///...`),
/// or newline-separated local file paths.
pub fn parse_clipboard_file_paths(text: &str) -> Vec<PathBuf> {
    let mut paths = Vec::new();
    for raw_line in text.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') || line == "copy" || line == "cut" {
            continue;
        }
        if let Some(rest) = line.strip_prefix("file://") {
            // Strip optional `localhost` authority (`file://localhost/path`)
            let path_part = rest.strip_prefix("localhost").unwrap_or(rest);
            let decoded = percent_decode(path_part);
            // On Windows `file:///C:/...` has a leading `/` before drive letter
            #[cfg(windows)]
            let decoded = {
                let b = decoded.as_bytes();
                if b.len() >= 3 && b[0] == b'/' && b[1].is_ascii_alphabetic() && b[2] == b':' {
                    decoded[1..].to_string()
                } else {
                    decoded
                }
            };
            if !decoded.is_empty() {
                paths.push(PathBuf::from(decoded));
            }
        } else {
            let candidate = PathBuf::from(line);
            if candidate.is_absolute() && candidate.exists() {
                paths.push(candidate);
            }
        }
    }
    paths
}

pub fn inspect_clipboard_paths(paths: &[PathBuf]) -> PasteClipboardResult {
    let mut opened = Vec::new();
    let mut failed = Vec::new();

    for path in paths {
        if !path.is_file() {
            continue;
        }
        match formats::inspect_image(path) {
            Ok(info) => opened.push(info),
            Err(err) => {
                let name = path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .map(String::from)
                    .unwrap_or_else(|| path.to_string_lossy().to_string());
                failed.push(format!("{name}: {err}"));
            }
        }
    }

    PasteClipboardResult { opened, failed }
}

pub fn save_rgba_clipboard_image(rgba: &RgbaImage, dir: &Path) -> Result<ImageInfo, String> {
    fs::create_dir_all(dir)
        .map_err(|e| format!("Erro ao criar pasta temporária: {e}"))?;

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let file_path = dir.join(format!("clipboard_{stamp}.png"));

    rgba.save_with_format(&file_path, ImageFormat::Png)
        .map_err(|e| format!("Erro ao salvar imagem colada: {e}"))?;

    formats::inspect_image(&file_path)
}

pub fn paste_clipboard_images(state: &AppClipboard) -> Result<PasteClipboardResult, String> {
    // 1. Try OS file list (copied files from file manager: Dolphin, Nautilus, Explorer, Finder)
    let file_list = state.with_clipboard(|cb| Ok(cb.get().file_list().ok()))?;
    if let Some(paths) = file_list {
        if !paths.is_empty() {
            let res = inspect_clipboard_paths(&paths);
            if !res.opened.is_empty() || !res.failed.is_empty() {
                return Ok(res);
            }
        }
    }

    // 2. Try raw image in memory (screenshots, browser copy, external editors, Smart Cutter Ctrl+C)
    let img_data = state.with_clipboard(|cb| Ok(cb.get_image().ok()))?;
    if let Some(img) = img_data {
        let w = img.width as u32;
        let h = img.height as u32;
        let rgba = RgbaImage::from_raw(w, h, img.bytes.into_owned())
            .ok_or_else(|| "Dados de imagem inválidos na área de transferência.".to_string())?;
        let temp_dir = std::env::temp_dir().join("smart-cutter-clipboard");
        let info = save_rgba_clipboard_image(&rgba, &temp_dir)?;
        return Ok(PasteClipboardResult {
            opened: vec![info],
            failed: Vec::new(),
        });
    }

    // 3. Fallback: text containing `file://` URIs or absolute paths (some Linux file managers)
    let text = state.with_clipboard(|cb| Ok(cb.get_text().ok()))?;
    if let Some(raw_text) = text {
        let paths = parse_clipboard_file_paths(&raw_text);
        if !paths.is_empty() {
            let res = inspect_clipboard_paths(&paths);
            if !res.opened.is_empty() || !res.failed.is_empty() {
                return Ok(res);
            }
        }
    }

    Err("Nenhuma imagem encontrada na área de transferência.".to_string())
}

pub fn copy_crop_to_clipboard(
    state: &AppClipboard,
    source_path: &Path,
    rotation: u16,
    flip_h: bool,
    flip_v: bool,
    area: &CropArea,
) -> Result<(u32, u32), String> {
    let img = formats::open_image_oriented(source_path)?;
    let oriented = export::apply_lossless_transform(img, rotation, flip_h, flip_v)?;
    let cropped = export::extract_rect_crop(&oriented, area)?.to_rgba8();
    let (w, h) = cropped.dimensions();

    state.with_clipboard(|cb| {
        cb.set_image(ImageData {
            width: w as usize,
            height: h as usize,
            bytes: Cow::Owned(cropped.into_raw()),
        })
        .map_err(|e| format!("Erro ao copiar imagem: {e}"))
    })?;

    Ok((w, h))
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;
    use tempfile::tempdir;

    #[test]
    fn parses_file_uris_with_spaces_utf8_and_gnome_header() {
        let uri_text = "copy\n# comment\nfile:///tmp/my%20photo.png\nfile://localhost/tmp/caf%C3%A9.webp\n";
        let paths = parse_clipboard_file_paths(uri_text);
        assert_eq!(
            paths,
            vec![
                PathBuf::from("/tmp/my photo.png"),
                PathBuf::from("/tmp/café.webp"),
            ]
        );
    }

    #[test]
    fn ignores_plain_text_that_is_not_a_file_path() {
        assert!(parse_clipboard_file_paths("hello world\nsome random text").is_empty());
    }

    #[test]
    fn inspects_multiple_copied_files_opening_valid_and_reporting_invalid() {
        let dir = tempdir().unwrap();
        let img1_path = dir.path().join("a.png");
        let img2_path = dir.path().join("b.png");
        let bad_path = dir.path().join("not_an_image.txt");

        RgbaImage::from_pixel(12, 8, Rgba([255, 0, 0, 128]))
            .save(&img1_path)
            .unwrap();
        RgbaImage::from_pixel(4, 6, Rgba([0, 255, 0, 255]))
            .save(&img2_path)
            .unwrap();
        fs::write(&bad_path, b"plain text").unwrap();

        let res = inspect_clipboard_paths(&[img1_path, bad_path, img2_path]);
        assert_eq!(res.opened.len(), 2);
        assert_eq!(res.opened[0].width, 12);
        assert_eq!(res.opened[1].width, 4);
        assert_eq!(res.failed.len(), 1);
        assert!(res.failed[0].contains("not_an_image.txt"));
    }

    #[test]
    fn saved_clipboard_png_preserves_alpha_transparency() {
        let dir = tempdir().unwrap();
        let mut rgba = RgbaImage::from_pixel(4, 4, Rgba([0, 0, 0, 0]));
        rgba.put_pixel(1, 1, Rgba([20, 180, 240, 128]));
        rgba.put_pixel(2, 2, Rgba([255, 255, 255, 255]));

        let info = save_rgba_clipboard_image(&rgba, dir.path()).unwrap();
        assert_eq!(info.width, 4);
        assert_eq!(info.height, 4);

        let reloaded = image::open(&info.path).unwrap().to_rgba8();
        assert_eq!(*reloaded.get_pixel(0, 0), Rgba([0, 0, 0, 0]));
        assert_eq!(*reloaded.get_pixel(1, 1), Rgba([20, 180, 240, 128]));
        assert_eq!(*reloaded.get_pixel(2, 2), Rgba([255, 255, 255, 255]));
    }
}
