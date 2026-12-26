pub mod naming;

use image::codecs::jpeg::JpegEncoder;
use image::codecs::webp::WebPEncoder;
use image::{ColorType, DynamicImage, ImageFormat, ImageReader, Rgb, RgbImage, RgbaImage};
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{BufWriter, Cursor};
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum OutputFormat {
    #[default]
    Png,
    Webp,
    Jpeg,
}

impl OutputFormat {
    pub fn extension(self) -> &'static str {
        match self {
            OutputFormat::Png => "png",
            OutputFormat::Webp => "webp",
            OutputFormat::Jpeg => "jpg",
        }
    }
}

pub fn default_jpeg_quality() -> u8 {
    90
}

pub fn save_image_in_format(
    img: &DynamicImage,
    out_path: &Path,
    format: OutputFormat,
    jpeg_quality: u8,
) -> Result<(), String> {
    match format {
        OutputFormat::Png => img
            .save_with_format(out_path, ImageFormat::Png)
            .map_err(|e| format!("Erro ao salvar PNG: {e}")),
        OutputFormat::Webp => {
            let rgba = img.to_rgba8();
            let (w, h) = rgba.dimensions();
            let file = File::create(out_path)
                .map_err(|e| format!("Erro ao criar arquivo WebP: {e}"))?;
            let writer = BufWriter::new(file);
            let encoder = WebPEncoder::new_lossless(writer);
            encoder
                .encode(&rgba, w, h, ColorType::Rgba8.into())
                .map_err(|e| format!("Erro ao salvar WebP sem perdas: {e}"))
        }
        OutputFormat::Jpeg => {
            let rgba = img.to_rgba8();
            let (w, h) = rgba.dimensions();
            let mut rgb = RgbImage::new(w, h);
            for y in 0..h {
                for x in 0..w {
                    let p = rgba.get_pixel(x, y);
                    let a = p[3] as u32;
                    let inv = 255 - a;
                    let r = ((p[0] as u32 * a + 255 * inv + 127) / 255) as u8;
                    let g = ((p[1] as u32 * a + 255 * inv + 127) / 255) as u8;
                    let b = ((p[2] as u32 * a + 255 * inv + 127) / 255) as u8;
                    rgb.put_pixel(x, y, Rgb([r, g, b]));
                }
            }
            let file = File::create(out_path)
                .map_err(|e| format!("Erro ao criar arquivo JPEG: {e}"))?;
            let mut writer = BufWriter::new(file);
            let quality = jpeg_quality.clamp(1, 100);
            let mut encoder = JpegEncoder::new_with_quality(&mut writer, quality);
            encoder
                .encode(&rgb, w, h, ColorType::Rgb8.into())
                .map_err(|e| format!("Erro ao salvar JPEG: {e}"))
        }
    }
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CropRecipe {
    pub source_path: String,
    pub output_dir: String,
    pub output_name: Option<String>,
    pub rotation: u16,
    #[serde(default)]
    pub flip_h: bool,
    #[serde(default)]
    pub flip_v: bool,
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
    #[serde(default)]
    pub output_format: OutputFormat,
    #[serde(default = "default_jpeg_quality")]
    pub jpeg_quality: u8,
    #[serde(default)]
    pub name_pattern: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub output_path: String,
    pub file_name: String,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImagePreviewResult {
    pub width: u32,
    pub height: u32,
    pub png_base64: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CropArea {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedAreaJson {
    pub areas: Vec<CropArea>,
    pub source_width: u32,
    pub source_height: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedAreaJson {
    pub areas: Vec<CropArea>,
    pub source_width: u32,
    pub source_height: u32,
    pub ignored_unsupported_count: usize,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawAreaEntry {
    x: u32,
    y: u32,
    width: u32,
    height: u32,
    #[serde(default)]
    ops: Option<Vec<serde_json::Value>>,
    #[serde(default)]
    inverted: Option<bool>,
    #[serde(default)]
    expand: Option<i32>,
    #[serde(default)]
    feather: Option<f32>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawMultiSavedAreaJson {
    areas: Vec<RawAreaEntry>,
    source_width: u32,
    source_height: u32,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LegacySavedAreaJson {
    x: u32,
    y: u32,
    width: u32,
    height: u32,
    source_width: u32,
    source_height: u32,
}

#[derive(Debug, Deserialize)]
#[serde(untagged)]
enum SavedAreaJsonInput {
    Multi(RawMultiSavedAreaJson),
    Legacy(LegacySavedAreaJson),
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchCropRecipe {
    pub source_paths: Vec<String>,
    pub output_dir: String,
    #[serde(default)]
    pub rotation: u16,
    #[serde(default)]
    pub flip_h: bool,
    #[serde(default)]
    pub flip_v: bool,
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchCropSkipped {
    pub source_path: String,
    pub file_name: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchCropResult {
    pub exported_files: Vec<String>,
    pub skipped: Vec<BatchCropSkipped>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MultiCropRecipe {
    pub source_path: String,
    pub output_dir: String,
    pub output_name: Option<String>,
    #[serde(default)]
    pub rotation: u16,
    #[serde(default)]
    pub flip_h: bool,
    #[serde(default)]
    pub flip_v: bool,
    pub areas: Vec<CropArea>,
    #[serde(default)]
    pub output_format: OutputFormat,
    #[serde(default = "default_jpeg_quality")]
    pub jpeg_quality: u8,
    #[serde(default)]
    pub name_pattern: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MultiCropResult {
    pub exported_files: Vec<String>,
    pub skipped: Vec<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchCropItem {
    pub source_path: String,
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
    #[serde(default)]
    pub area_index: Option<u32>,
    #[serde(default)]
    pub rotation: Option<u16>,
    #[serde(default)]
    pub flip_h: Option<bool>,
    #[serde(default)]
    pub flip_v: Option<bool>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchItemsRecipe {
    pub items: Vec<BatchCropItem>,
    pub output_dir: String,
    #[serde(default)]
    pub rotation: u16,
    #[serde(default)]
    pub flip_h: bool,
    #[serde(default)]
    pub flip_v: bool,
    #[serde(default)]
    pub output_format: OutputFormat,
    #[serde(default = "default_jpeg_quality")]
    pub jpeg_quality: u8,
    #[serde(default)]
    pub name_pattern: Option<String>,
}

fn is_supported_rect_entry(entry: &RawAreaEntry) -> bool {
    if entry.inverted.unwrap_or(false) {
        return false;
    }
    if entry.expand.unwrap_or(0) != 0 {
        return false;
    }
    if entry.feather.unwrap_or(0.0) > 0.0 {
        return false;
    }
    if let Some(ops) = &entry.ops {
        if ops.is_empty() {
            return true;
        }
        if ops.len() > 1 {
            return false;
        }
        let op_kind = ops[0].get("op").and_then(|v| v.as_str()).unwrap_or("replace");
        let shape_kind = ops[0]
            .get("shape")
            .and_then(|s| s.get("kind"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        return op_kind == "replace" && shape_kind == "rect";
    }
    true
}

pub fn save_area_json(path: &Path, area: &SavedAreaJson) -> Result<(), String> {
    if area.areas.is_empty() || area.areas.iter().any(|a| a.width == 0 || a.height == 0) {
        return Err("Todas as áreas precisam ter largura e altura maiores que zero.".to_string());
    }
    let json = serde_json::to_string_pretty(area)
        .map_err(|e| format!("Erro ao serializar área em JSON: {e}"))?;
    fs::write(path, json).map_err(|e| format!("Erro ao salvar arquivo JSON: {e}"))
}

pub fn load_area_json(path: &Path) -> Result<LoadedAreaJson, String> {
    let raw = fs::read_to_string(path)
        .map_err(|e| format!("Erro ao ler arquivo JSON: {e}"))?;
    let parsed: SavedAreaJsonInput = serde_json::from_str(&raw)
        .map_err(|e| format!("JSON de área inválido: {e}"))?;

    let (areas, source_width, source_height, ignored_unsupported_count) = match parsed {
        SavedAreaJsonInput::Multi(m) => {
            let mut valid = Vec::new();
            let mut ignored = 0usize;
            for entry in m.areas {
                if !is_supported_rect_entry(&entry) {
                    ignored += 1;
                    continue;
                }
                if entry.width == 0 || entry.height == 0 {
                    continue;
                }
                valid.push(CropArea {
                    x: entry.x,
                    y: entry.y,
                    width: entry.width,
                    height: entry.height,
                });
            }
            (valid, m.source_width, m.source_height, ignored)
        }
        SavedAreaJsonInput::Legacy(l) => {
            let areas = if l.width > 0 && l.height > 0 {
                vec![CropArea {
                    x: l.x,
                    y: l.y,
                    width: l.width,
                    height: l.height,
                }]
            } else {
                Vec::new()
            };
            (areas, l.source_width, l.source_height, 0)
        }
    };

    if areas.is_empty() {
        if ignored_unsupported_count > 0 {
            return Err(
                "As áreas deste arquivo usam formas não suportadas e foram ignoradas.".to_string(),
            );
        }
        return Err("O arquivo JSON não contém áreas válidas.".to_string());
    }

    Ok(LoadedAreaJson {
        areas,
        source_width,
        source_height,
        ignored_unsupported_count,
    })
}

fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3f) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((triple >> 6) & 0x3f) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(triple & 0x3f) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

pub fn encode_rgba_png_base64(img: &RgbaImage) -> Result<String, String> {
    let mut buf = Cursor::new(Vec::new());
    DynamicImage::ImageRgba8(img.clone())
        .write_to(&mut buf, ImageFormat::Png)
        .map_err(|e| format!("Erro ao codificar prévia PNG: {e}"))?;
    Ok(base64_encode(&buf.into_inner()))
}

pub fn export_batch_crop_png(recipe: &BatchCropRecipe) -> Result<BatchCropResult, String> {
    if recipe.source_paths.is_empty() {
        return Err("Nenhuma imagem informada para exportação em lote.".to_string());
    }
    if recipe.width == 0 || recipe.height == 0 {
        return Err("A área de corte precisa ter largura e altura maiores que zero.".to_string());
    }
    let output_dir = Path::new(&recipe.output_dir);
    if !output_dir.exists() || !output_dir.is_dir() {
        return Err(format!(
            "Pasta de destino inválida: {}",
            output_dir.display()
        ));
    }

    let mut exported_files = Vec::new();
    let mut skipped = Vec::new();

    for src in &recipe.source_paths {
        let src_path = Path::new(src);
        let file_name = src_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("imagem")
            .to_string();

        let opened = ImageReader::open(src_path)
            .map_err(|e| format!("Erro ao abrir: {e}"))
            .and_then(|r| {
                r.with_guessed_format()
                    .map_err(|e| format!("Erro ao detectar formato: {e}"))
            })
            .and_then(|r| r.decode().map_err(|e| format!("Erro ao decodificar: {e}")))
            .and_then(|img| {
                apply_lossless_transform(img, recipe.rotation, recipe.flip_h, recipe.flip_v)
            });

        let oriented = match opened {
            Ok(img) => img,
            Err(reason) => {
                skipped.push(BatchCropSkipped {
                    source_path: src.clone(),
                    file_name,
                    reason,
                });
                continue;
            }
        };

        let end_x = recipe.x.saturating_add(recipe.width);
        let end_y = recipe.y.saturating_add(recipe.height);
        if end_x > oriented.width() || end_y > oriented.height() {
            skipped.push(BatchCropSkipped {
                source_path: src.clone(),
                file_name: file_name.clone(),
                reason: format!(
                    "Imagem {}×{} menor que a área ({}×{} em {}, {})",
                    oriented.width(),
                    oriented.height(),
                    recipe.width,
                    recipe.height,
                    recipe.x,
                    recipe.y
                ),
            });
            continue;
        }

        let cropped = oriented.crop_imm(recipe.x, recipe.y, recipe.width, recipe.height);
        let stem = src_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("corte");
        let out_path = naming::resolve_unique_path(output_dir, stem, "png", Some(src_path));
        if let Err(e) = cropped.save_with_format(&out_path, ImageFormat::Png) {
            skipped.push(BatchCropSkipped {
                source_path: src.clone(),
                file_name,
                reason: format!("Erro ao salvar PNG: {e}"),
            });
            continue;
        }
        exported_files.push(out_path.to_string_lossy().to_string());
    }

    Ok(BatchCropResult {
        exported_files,
        skipped,
    })
}

pub fn export_multi_crop_png(recipe: &MultiCropRecipe) -> Result<MultiCropResult, String> {
    if recipe.areas.is_empty() {
        return Err("Nenhuma área informada para exportação.".to_string());
    }
    let source_path = Path::new(&recipe.source_path);
    if !source_path.exists() {
        return Err(format!(
            "Arquivo original não encontrado: {}",
            source_path.display()
        ));
    }
    let output_dir = Path::new(&recipe.output_dir);
    if !output_dir.exists() || !output_dir.is_dir() {
        return Err(format!(
            "Pasta de destino inválida: {}",
            output_dir.display()
        ));
    }

    let img = ImageReader::open(source_path)
        .map_err(|e| format!("Erro ao abrir imagem original: {e}"))?
        .with_guessed_format()
        .map_err(|e| format!("Erro ao detectar formato da imagem: {e}"))?
        .decode()
        .map_err(|e| format!("Erro ao decodificar imagem original: {e}"))?;

    let oriented = apply_lossless_transform(img, recipe.rotation, recipe.flip_h, recipe.flip_v)?;
    let (img_w, img_h) = (oriented.width(), oriented.height());

    let default_stem = source_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("corte");
    let requested_name = recipe
        .output_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(default_stem);
    let sanitized_base = naming::sanitize_filename(requested_name);

    let mut exported_files = Vec::new();
    let mut skipped = Vec::new();

    for (idx, area) in recipe.areas.iter().enumerate() {
        let num = idx + 1;
        if area.width == 0 || area.height == 0 {
            skipped.push(format!("Área #{num}: tamanho inválido"));
            continue;
        }
        let end_x = area.x.saturating_add(area.width);
        let end_y = area.y.saturating_add(area.height);
        if end_x > img_w || end_y > img_h {
            skipped.push(format!(
                "Área #{num}: ultrapassa os limites da imagem ({img_w}×{img_h})"
            ));
            continue;
        }

        let cropped = match extract_rect_crop(&oriented, area) {
            Ok(img) => img,
            Err(reason) => {
                skipped.push(format!("Área #{num}: {reason}"));
                continue;
            }
        };
        let base_name = naming::render_name_template(
            recipe.name_pattern.as_deref(),
            &sanitized_base,
            Some(num as u32),
            None,
            None,
            cropped.width(),
            cropped.height(),
        );
        let out_path = naming::resolve_unique_path(
            output_dir,
            &base_name,
            recipe.output_format.extension(),
            Some(source_path),
        );
        save_image_in_format(&cropped, &out_path, recipe.output_format, recipe.jpeg_quality)
            .map_err(|e| format!("Área #{num}: {e}"))?;
        exported_files.push(out_path.to_string_lossy().to_string());
    }

    Ok(MultiCropResult {
        exported_files,
        skipped,
    })
}

pub fn export_batch_items_png(recipe: &BatchItemsRecipe) -> Result<BatchCropResult, String> {
    if recipe.items.is_empty() {
        return Err("Nenhuma imagem informada para exportação em lote.".to_string());
    }
    let output_dir = Path::new(&recipe.output_dir);
    if !output_dir.exists() || !output_dir.is_dir() {
        return Err(format!(
            "Pasta de destino inválida: {}",
            output_dir.display()
        ));
    }

    let mut exported_files = Vec::new();
    let mut skipped = Vec::new();

    let is_multi_batch = recipe.items.len() > 1;
    for (batch_pos, item) in recipe.items.iter().enumerate() {
        let src_path = Path::new(&item.source_path);
        let file_name = src_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("imagem")
            .to_string();

        if item.width == 0 || item.height == 0 {
            skipped.push(BatchCropSkipped {
                source_path: item.source_path.clone(),
                file_name,
                reason: "Área com largura ou altura zero".to_string(),
            });
            continue;
        }

        let item_rot = item.rotation.unwrap_or(recipe.rotation);
        let item_flip_h = item.flip_h.unwrap_or(recipe.flip_h);
        let item_flip_v = item.flip_v.unwrap_or(recipe.flip_v);

        let opened = ImageReader::open(src_path)
            .map_err(|e| format!("Erro ao abrir: {e}"))
            .and_then(|r| {
                r.with_guessed_format()
                    .map_err(|e| format!("Erro ao detectar formato: {e}"))
            })
            .and_then(|r| r.decode().map_err(|e| format!("Erro ao decodificar: {e}")))
            .and_then(|img| apply_lossless_transform(img, item_rot, item_flip_h, item_flip_v));

        let oriented = match opened {
            Ok(img) => img,
            Err(reason) => {
                skipped.push(BatchCropSkipped {
                    source_path: item.source_path.clone(),
                    file_name,
                    reason,
                });
                continue;
            }
        };

        let end_x = item.x.saturating_add(item.width);
        let end_y = item.y.saturating_add(item.height);
        if end_x > oriented.width() || end_y > oriented.height() {
            skipped.push(BatchCropSkipped {
                source_path: item.source_path.clone(),
                file_name,
                reason: format!(
                    "Imagem {}×{} menor que a área ({}×{} em {}, {})",
                    oriented.width(),
                    oriented.height(),
                    item.width,
                    item.height,
                    item.x,
                    item.y
                ),
            });
            continue;
        }

        let area = CropArea {
            x: item.x,
            y: item.y,
            width: item.width,
            height: item.height,
        };
        let cropped = match extract_rect_crop(&oriented, &area) {
            Ok(img) => img,
            Err(reason) => {
                skipped.push(BatchCropSkipped {
                    source_path: item.source_path.clone(),
                    file_name,
                    reason,
                });
                continue;
            }
        };
        let stem = src_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("corte");
        let effective_index = item
            .area_index
            .or(if is_multi_batch { Some((batch_pos + 1) as u32) } else { None });
        let base_name = naming::render_name_template(
            recipe.name_pattern.as_deref(),
            stem,
            effective_index,
            None,
            None,
            cropped.width(),
            cropped.height(),
        );
        let out_path = naming::resolve_unique_path(
            output_dir,
            &base_name,
            recipe.output_format.extension(),
            Some(src_path),
        );
        if let Err(e) = save_image_in_format(
            &cropped,
            &out_path,
            recipe.output_format,
            recipe.jpeg_quality,
        ) {
            skipped.push(BatchCropSkipped {
                source_path: item.source_path.clone(),
                file_name,
                reason: e,
            });
            continue;
        }
        exported_files.push(out_path.to_string_lossy().to_string());
    }

    Ok(BatchCropResult {
        exported_files,
        skipped,
    })
}

pub fn apply_lossless_rotation(img: DynamicImage, rotation: u16) -> Result<DynamicImage, String> {
    match rotation % 360 {
        0 => Ok(img),
        90 => Ok(img.rotate90()),
        180 => Ok(img.rotate180()),
        270 => Ok(img.rotate270()),
        other => Err(format!(
            "Rotação inválida: {other}°. Use 0, 90, 180 ou 270."
        )),
    }
}

/// Applies lossless rotation (0/90/180/270° CW) followed by optional horizontal
/// and vertical flips in the oriented coordinate space.
pub fn apply_lossless_transform(
    img: DynamicImage,
    rotation: u16,
    flip_h: bool,
    flip_v: bool,
) -> Result<DynamicImage, String> {
    let mut transformed = apply_lossless_rotation(img, rotation)?;
    if flip_h {
        transformed = transformed.fliph();
    }
    if flip_v {
        transformed = transformed.flipv();
    }
    Ok(transformed)
}

/// Extracts a lossless rectangular crop from `oriented`.
pub fn extract_rect_crop(oriented: &DynamicImage, area: &CropArea) -> Result<DynamicImage, String> {
    let (img_w, img_h) = (oriented.width(), oriented.height());
    if area.width == 0 || area.height == 0 {
        return Err("A área de corte precisa ter largura e altura maiores que zero.".to_string());
    }
    let end_x = area
        .x
        .checked_add(area.width)
        .ok_or_else(|| "Coordenada X fora dos limites.".to_string())?;
    let end_y = area
        .y
        .checked_add(area.height)
        .ok_or_else(|| "Coordenada Y fora dos limites.".to_string())?;
    if end_x > img_w || end_y > img_h {
        return Err(format!(
            "Área de corte ({}, {} + {}x{}) ultrapassa os limites da imagem ({}x{}).",
            area.x, area.y, area.width, area.height, img_w, img_h
        ));
    }
    Ok(oriented.crop_imm(area.x, area.y, area.width, area.height))
}

pub fn crop_and_export_png(recipe: &CropRecipe) -> Result<ExportResult, String> {
    if recipe.width == 0 || recipe.height == 0 {
        return Err("A área de corte precisa ter largura e altura maiores que zero.".to_string());
    }

    let source_path = Path::new(&recipe.source_path);
    if !source_path.exists() {
        return Err(format!(
            "Arquivo original não encontrado: {}",
            source_path.display()
        ));
    }

    let output_dir = Path::new(&recipe.output_dir);
    if !output_dir.exists() || !output_dir.is_dir() {
        return Err(format!(
            "Pasta de destino inválida: {}",
            output_dir.display()
        ));
    }

    let img = ImageReader::open(source_path)
        .map_err(|e| format!("Erro ao abrir imagem original: {e}"))?
        .with_guessed_format()
        .map_err(|e| format!("Erro ao detectar formato da imagem: {e}"))?
        .decode()
        .map_err(|e| format!("Erro ao decodificar imagem original: {e}"))?;

    let oriented = apply_lossless_transform(img, recipe.rotation, recipe.flip_h, recipe.flip_v)?;
    let area = CropArea {
        x: recipe.x,
        y: recipe.y,
        width: recipe.width,
        height: recipe.height,
    };
    let cropped = extract_rect_crop(&oriented, &area)?;

    let default_stem = source_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("corte");
    let requested_name = recipe
        .output_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(default_stem);

    let rendered_name = naming::render_name_template(
        recipe.name_pattern.as_deref(),
        requested_name,
        None,
        None,
        None,
        cropped.width(),
        cropped.height(),
    );
    let out_path = naming::resolve_unique_path(
        output_dir,
        &rendered_name,
        recipe.output_format.extension(),
        Some(source_path),
    );

    save_image_in_format(&cropped, &out_path, recipe.output_format, recipe.jpeg_quality)?;

    let file_name = out_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("corte.png")
        .to_string();

    Ok(ExportResult {
        output_path: out_path.to_string_lossy().to_string(),
        file_name,
        width: cropped.width(),
        height: cropped.height(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};
    use tempfile::tempdir;

    fn plain_area(x: u32, y: u32, width: u32, height: u32) -> CropArea {
        CropArea {
            x,
            y,
            width,
            height,
        }
    }

    fn make_pattern_image(w: u32, h: u32) -> RgbaImage {
        let mut img = RgbaImage::new(w, h);
        for y in 0..h {
            for x in 0..w {
                let r = ((x * 17 + y * 3) % 256) as u8;
                let g = ((y * 23 + x * 5) % 256) as u8;
                let b = (((x + y) * 11) % 256) as u8;
                let a = if (x + y) % 5 == 0 { 128 } else { 255 };
                img.put_pixel(x, y, Rgba([r, g, b, a]));
            }
        }
        img
    }

    #[test]
    fn exported_pixels_are_identical_to_original_and_original_is_untouched() {
        let dir = tempdir().unwrap();
        let src_path = dir.path().join("original.png");
        let out_dir = dir.path().join("out");
        fs::create_dir_all(&out_dir).unwrap();

        let original = make_pattern_image(32, 24);
        original.save(&src_path).unwrap();
        let original_bytes_before = fs::read(&src_path).unwrap();

        let recipe = CropRecipe {
            source_path: src_path.to_string_lossy().to_string(),
            output_dir: out_dir.to_string_lossy().to_string(),
            output_name: Some("Corte Ação 01".to_string()),
            rotation: 0,
            flip_h: false,
            flip_v: false,
            x: 5,
            y: 4,
            width: 12,
            height: 10,
            output_format: OutputFormat::Png,
            jpeg_quality: 90,
            name_pattern: None,
        };

        let result = crop_and_export_png(&recipe).unwrap();
        assert_eq!(result.file_name, "Corte_Acao_01.png");
        assert_eq!(result.width, 12);
        assert_eq!(result.height, 10);

        let exported = image::open(&result.output_path).unwrap().to_rgba8();
        assert_eq!(exported.dimensions(), (12, 10));

        for y in 0..10 {
            for x in 0..12 {
                assert_eq!(
                    exported.get_pixel(x, y),
                    original.get_pixel(x + 5, y + 4),
                    "Pixel mismatch at ({x}, {y})"
                );
            }
        }

        let original_bytes_after = fs::read(&src_path).unwrap();
        assert_eq!(original_bytes_before, original_bytes_after);
    }

    #[test]
    fn lossless_rotation_90_180_270_preserves_exact_pixels() {
        let dir = tempdir().unwrap();
        let src_path = dir.path().join("rot_src.png");
        let out_dir = dir.path().join("out");
        fs::create_dir_all(&out_dir).unwrap();

        let original = make_pattern_image(10, 6);
        original.save(&src_path).unwrap();
        let dyn_orig = DynamicImage::ImageRgba8(original);

        for (rot, expected_img) in [
            (90u16, dyn_orig.rotate90().to_rgba8()),
            (180u16, dyn_orig.rotate180().to_rgba8()),
            (270u16, dyn_orig.rotate270().to_rgba8()),
        ] {
            let recipe = CropRecipe {
                source_path: src_path.to_string_lossy().to_string(),
                output_dir: out_dir.to_string_lossy().to_string(),
                output_name: Some(format!("rot_{rot}")),
                rotation: rot,
                flip_h: false,
                flip_v: false,
                x: 1,
                y: 1,
                width: 4,
                height: 4,
                output_format: OutputFormat::Png,
                jpeg_quality: 90,
                name_pattern: None,
            };
            let res = crop_and_export_png(&recipe).unwrap();
            let exported = image::open(&res.output_path).unwrap().to_rgba8();
            for y in 0..4 {
                for x in 0..4 {
                    assert_eq!(
                        exported.get_pixel(x, y),
                        expected_img.get_pixel(x + 1, y + 1),
                        "Mismatch at rot {rot} ({x}, {y})"
                    );
                }
            }
        }
    }

    #[test]
    fn exporting_twice_does_not_overwrite_first_file() {
        let dir = tempdir().unwrap();
        let src_path = dir.path().join("sprite.png");
        let original = make_pattern_image(16, 16);
        original.save(&src_path).unwrap();

        let recipe1 = CropRecipe {
            source_path: src_path.to_string_lossy().to_string(),
            output_dir: dir.path().to_string_lossy().to_string(),
            output_name: Some("sprite".to_string()),
            rotation: 0,
            flip_h: false,
            flip_v: false,
            x: 0,
            y: 0,
            width: 8,
            height: 8,
            output_format: OutputFormat::Png,
            jpeg_quality: 90,
            name_pattern: None,
        };
        let res1 = crop_and_export_png(&recipe1).unwrap();
        assert_eq!(res1.file_name, "sprite_001.png");

        let recipe2 = CropRecipe {
            x: 8,
            y: 8,
            ..recipe1.clone()
        };
        let res2 = crop_and_export_png(&recipe2).unwrap();
        assert_eq!(res2.file_name, "sprite_002.png");

        let img1 = image::open(&res1.output_path).unwrap().to_rgba8();
        let img2 = image::open(&res2.output_path).unwrap().to_rgba8();
        assert_eq!(img1.get_pixel(0, 0), original.get_pixel(0, 0));
        assert_eq!(img2.get_pixel(0, 0), original.get_pixel(8, 8));
    }

    #[test]
    fn rejects_out_of_bounds_or_zero_size() {
        let dir = tempdir().unwrap();
        let src_path = dir.path().join("tiny.png");
        make_pattern_image(8, 8).save(&src_path).unwrap();

        let bad_bounds = CropRecipe {
            source_path: src_path.to_string_lossy().to_string(),
            output_dir: dir.path().to_string_lossy().to_string(),
            output_name: None,
            rotation: 0,
            flip_h: false,
            flip_v: false,
            x: 5,
            y: 0,
            width: 5,
            height: 4,
            output_format: OutputFormat::Png,
            jpeg_quality: 90,
            name_pattern: None,
        };
        assert!(crop_and_export_png(&bad_bounds).is_err());

        let zero_size = CropRecipe {
            width: 0,
            ..bad_bounds
        };
        assert!(crop_and_export_png(&zero_size).is_err());
    }

    #[test]
    fn lossless_flip_horizontal_vertical_and_combined_with_rotation() {
        let dir = tempdir().unwrap();
        let src_path = dir.path().join("flip_src.png");
        let out_dir = dir.path().join("out");
        fs::create_dir_all(&out_dir).unwrap();

        let original = make_pattern_image(12, 8);
        original.save(&src_path).unwrap();
        let dyn_orig = DynamicImage::ImageRgba8(original);

        let cases: &[(u16, bool, bool)] = &[
            (0, true, false),
            (0, false, true),
            (0, true, true),
            (90, true, false),
            (90, false, true),
            (180, true, true),
            (270, true, false),
            (270, false, true),
        ];

        for &(rot, flip_h, flip_v) in cases {
            let mut expected = match rot {
                90 => dyn_orig.rotate90(),
                180 => dyn_orig.rotate180(),
                270 => dyn_orig.rotate270(),
                _ => dyn_orig.clone(),
            };
            if flip_h {
                expected = expected.fliph();
            }
            if flip_v {
                expected = expected.flipv();
            }
            let expected_rgba = expected.to_rgba8();

            let recipe = CropRecipe {
                source_path: src_path.to_string_lossy().to_string(),
                output_dir: out_dir.to_string_lossy().to_string(),
                output_name: Some(format!("case_{rot}_{flip_h}_{flip_v}")),
                rotation: rot,
                flip_h,
                flip_v,
                x: 2,
                y: 1,
                width: 5,
                height: 4,
                output_format: OutputFormat::Png,
                jpeg_quality: 90,
                name_pattern: None,
            };
            let res = crop_and_export_png(&recipe).unwrap();
            let exported = image::open(&res.output_path).unwrap().to_rgba8();
            assert_eq!(exported.dimensions(), (5, 4));
            for y in 0..4 {
                for x in 0..5 {
                    assert_eq!(
                        exported.get_pixel(x, y),
                        expected_rgba.get_pixel(x + 2, y + 1),
                        "Pixel mismatch for rot={rot} flipH={flip_h} flipV={flip_v} at ({x},{y})"
                    );
                }
            }
        }
    }

    #[test]
    fn saves_and_loads_area_json_roundtrip_legacy_and_ignores_removed_shapes() {
        let dir = tempdir().unwrap();
        let json_path = dir.path().join("areas_heroi.json");
        let area = SavedAreaJson {
            areas: vec![
                plain_area(120, 80, 256, 128),
                plain_area(400, 200, 64, 64),
            ],
            source_width: 1000,
            source_height: 1000,
        };
        save_area_json(&json_path, &area).unwrap();
        let loaded = load_area_json(&json_path).unwrap();
        assert_eq!(loaded.areas, area.areas);
        assert_eq!(loaded.ignored_unsupported_count, 0);

        // Legacy single-area JSON continues working
        let legacy_path = dir.path().join("legacy.json");
        fs::write(
            &legacy_path,
            r#"{"x":10,"y":20,"width":30,"height":40,"sourceWidth":500,"sourceHeight":500}"#,
        )
        .unwrap();
        let loaded_legacy = load_area_json(&legacy_path).unwrap();
        assert_eq!(loaded_legacy.areas, vec![plain_area(10, 20, 30, 40)]);
        assert_eq!(loaded_legacy.source_width, 500);
        assert_eq!(loaded_legacy.source_height, 500);

        // JSON with removed shapes (ellipse, wand, inverted) ignores unsupported without crashing
        let mixed_path = dir.path().join("mixed.json");
        fs::write(
            &mixed_path,
            r#"{
              "sourceWidth": 500,
              "sourceHeight": 500,
              "areas": [
                {"x":10,"y":20,"width":30,"height":40,"ops":[{"op":"replace","shape":{"kind":"rect","x":10,"y":20,"width":30,"height":40}}]},
                {"x":50,"y":50,"width":60,"height":60,"ops":[{"op":"replace","shape":{"kind":"ellipse","x":50,"y":50,"width":60,"height":60}}]},
                {"x":1,"y":1,"width":20,"height":20,"ops":[{"op":"replace","shape":{"kind":"wand","seedX":5,"seedY":5,"tolerance":24,"contiguous":true}}]},
                {"x":0,"y":0,"width":10,"height":10,"inverted":true}
              ]
            }"#,
        )
        .unwrap();
        let loaded_mixed = load_area_json(&mixed_path).unwrap();
        assert_eq!(loaded_mixed.areas, vec![plain_area(10, 20, 30, 40)]);
        assert_eq!(loaded_mixed.ignored_unsupported_count, 3);

        // JSON with ONLY removed shapes returns clear error
        let only_removed_path = dir.path().join("only_removed.json");
        fs::write(
            &only_removed_path,
            r#"{
              "sourceWidth": 500,
              "sourceHeight": 500,
              "areas": [
                {"x":50,"y":50,"width":60,"height":60,"ops":[{"op":"replace","shape":{"kind":"ellipse","x":50,"y":50,"width":60,"height":60}}]}
              ]
            }"#,
        )
        .unwrap();
        let err = load_area_json(&only_removed_path).unwrap_err();
        assert!(err.contains("não suportadas"));
    }

    #[test]
    fn batch_crop_exports_valid_images_and_skips_too_small_without_miscropping() {
        let dir = tempdir().unwrap();
        let big_path = dir.path().join("grande.png");
        let small_path = dir.path().join("pequena.png");
        let out_dir = dir.path().join("saida");
        fs::create_dir_all(&out_dir).unwrap();

        let big = make_pattern_image(40, 40);
        let small = make_pattern_image(12, 12);
        big.save(&big_path).unwrap();
        small.save(&small_path).unwrap();

        let recipe = BatchCropRecipe {
            source_paths: vec![
                big_path.to_string_lossy().to_string(),
                small_path.to_string_lossy().to_string(),
            ],
            output_dir: out_dir.to_string_lossy().to_string(),
            rotation: 0,
            flip_h: false,
            flip_v: false,
            x: 10,
            y: 10,
            width: 20,
            height: 20,
        };

        let res = export_batch_crop_png(&recipe).unwrap();
        assert_eq!(res.exported_files.len(), 1);
        assert_eq!(res.skipped.len(), 1);
        assert_eq!(res.skipped[0].file_name, "pequena.png");

        let exported = image::open(&res.exported_files[0]).unwrap().to_rgba8();
        assert_eq!(exported.dimensions(), (20, 20));
        assert_eq!(exported.get_pixel(0, 0), big.get_pixel(10, 10));
    }

    #[test]
    fn multi_crop_exports_all_numbered_areas_losslessly_without_overwriting() {
        let dir = tempdir().unwrap();
        let src_path = dir.path().join("folha.png");
        let out_dir = dir.path().join("saida");
        fs::create_dir_all(&out_dir).unwrap();

        let original = make_pattern_image(40, 40);
        original.save(&src_path).unwrap();

        let recipe = MultiCropRecipe {
            source_path: src_path.to_string_lossy().to_string(),
            output_dir: out_dir.to_string_lossy().to_string(),
            output_name: Some("Recorte".to_string()),
            rotation: 0,
            flip_h: false,
            flip_v: false,
            areas: vec![
                plain_area(0, 0, 10, 10),
                plain_area(12, 8, 14, 12),
                plain_area(25, 20, 10, 15),
            ],
            output_format: OutputFormat::Png,
            jpeg_quality: 90,
            name_pattern: None,
        };

        let first = export_multi_crop_png(&recipe).unwrap();
        assert_eq!(first.exported_files.len(), 3);
        assert!(first.skipped.is_empty());

        let img1 = image::open(&first.exported_files[0]).unwrap().to_rgba8();
        let img2 = image::open(&first.exported_files[1]).unwrap().to_rgba8();
        let img3 = image::open(&first.exported_files[2]).unwrap().to_rgba8();
        assert_eq!(img1.get_pixel(0, 0), original.get_pixel(0, 0));
        assert_eq!(img2.get_pixel(0, 0), original.get_pixel(12, 8));
        assert_eq!(img3.get_pixel(0, 0), original.get_pixel(25, 20));

        let second = export_multi_crop_png(&recipe).unwrap();
        assert_eq!(second.exported_files.len(), 3);
        for (a, b) in first.exported_files.iter().zip(second.exported_files.iter()) {
            assert_ne!(a, b);
            assert!(Path::new(a).exists());
            assert!(Path::new(b).exists());
        }
    }

    #[test]
    fn batch_with_invalid_file_finishes_remaining_and_reports_error() {
        let dir = tempdir().unwrap();
        let valid1 = dir.path().join("ok1.png");
        let invalid = dir.path().join("corrompido.png");
        let valid2 = dir.path().join("ok2.png");
        let out_dir = dir.path().join("out");
        fs::create_dir_all(&out_dir).unwrap();

        let img1 = make_pattern_image(30, 30);
        let img2 = make_pattern_image(60, 60);
        img1.save(&valid1).unwrap();
        fs::write(&invalid, b"not a valid png file").unwrap();
        img2.save(&valid2).unwrap();

        let recipe = BatchItemsRecipe {
            output_dir: out_dir.to_string_lossy().to_string(),
            rotation: 0,
            flip_h: false,
            flip_v: false,
            output_format: OutputFormat::Png,
            jpeg_quality: 90,
            name_pattern: None,
            items: vec![
                BatchCropItem {
                    source_path: valid1.to_string_lossy().to_string(),
                    x: 5,
                    y: 5,
                    width: 10,
                    height: 10,
                    area_index: None,
                    rotation: None,
                    flip_h: None,
                    flip_v: None,
                },
                BatchCropItem {
                    source_path: invalid.to_string_lossy().to_string(),
                    x: 5,
                    y: 5,
                    width: 10,
                    height: 10,
                    area_index: None,
                    rotation: None,
                    flip_h: None,
                    flip_v: None,
                },
                BatchCropItem {
                    source_path: valid2.to_string_lossy().to_string(),
                    x: 10,
                    y: 10,
                    width: 20,
                    height: 20,
                    area_index: None,
                    rotation: None,
                    flip_h: None,
                    flip_v: None,
                },
            ],
        };

        let res = export_batch_items_png(&recipe).unwrap();
        assert_eq!(res.exported_files.len(), 2);
        assert_eq!(res.skipped.len(), 1);
        assert_eq!(res.skipped[0].file_name, "corrompido.png");
        assert!(!res.skipped[0].reason.is_empty());

        let out1 = image::open(&res.exported_files[0]).unwrap().to_rgba8();
        let out2 = image::open(&res.exported_files[1]).unwrap().to_rgba8();
        assert_eq!(out1.dimensions(), (10, 10));
        assert_eq!(out2.dimensions(), (20, 20));
    }

    #[test]
    fn batch_items_respect_per_image_rotation_and_flip_without_leaking() {
        let dir = tempdir().unwrap();
        let img_a_path = dir.path().join("a.png");
        let img_b_path = dir.path().join("b.png");
        let out_dir = dir.path().join("out");
        fs::create_dir_all(&out_dir).unwrap();

        let img_a = make_pattern_image(12, 8);
        let img_b = make_pattern_image(12, 8);
        img_a.save(&img_a_path).unwrap();
        img_b.save(&img_b_path).unwrap();

        let recipe = BatchItemsRecipe {
            output_dir: out_dir.to_string_lossy().to_string(),
            rotation: 90,
            flip_h: true,
            flip_v: false,
            output_format: OutputFormat::Png,
            jpeg_quality: 90,
            name_pattern: None,
            items: vec![
                BatchCropItem {
                    source_path: img_a_path.to_string_lossy().to_string(),
                    x: 0,
                    y: 0,
                    width: 4,
                    height: 4,
                    area_index: None,
                    rotation: Some(90),
                    flip_h: Some(true),
                    flip_v: Some(false),
                },
                BatchCropItem {
                    source_path: img_b_path.to_string_lossy().to_string(),
                    x: 0,
                    y: 0,
                    width: 4,
                    height: 4,
                    area_index: None,
                    rotation: Some(0),
                    flip_h: Some(false),
                    flip_v: Some(false),
                },
            ],
        };

        let res = export_batch_items_png(&recipe).unwrap();
        assert_eq!(res.exported_files.len(), 2);
        assert!(res.skipped.is_empty());

        let expected_a = DynamicImage::ImageRgba8(img_a)
            .rotate90()
            .fliph()
            .to_rgba8();
        let exported_a = image::open(&res.exported_files[0]).unwrap().to_rgba8();
        let exported_b = image::open(&res.exported_files[1]).unwrap().to_rgba8();

        assert_eq!(exported_a.get_pixel(2, 1), expected_a.get_pixel(2, 1));
        assert_eq!(exported_b.get_pixel(2, 1), img_b.get_pixel(2, 1));
        assert_ne!(exported_a.get_pixel(2, 1), exported_b.get_pixel(2, 1));
    }

    #[test]
    fn exporting_to_nonexistent_folder_returns_clear_error() {
        let dir = tempdir().unwrap();
        let src_path = dir.path().join("src.png");
        make_pattern_image(16, 16).save(&src_path).unwrap();

        let missing_dir = dir.path().join("pasta_apagada");
        let recipe = CropRecipe {
            source_path: src_path.to_string_lossy().to_string(),
            output_dir: missing_dir.to_string_lossy().to_string(),
            output_name: Some("teste".to_string()),
            rotation: 0,
            flip_h: false,
            flip_v: false,
            x: 0,
            y: 0,
            width: 8,
            height: 8,
            output_format: OutputFormat::Png,
            jpeg_quality: 90,
            name_pattern: None,
        };

        let err = crop_and_export_png(&recipe).unwrap_err();
        assert!(err.contains("Pasta de destino inválida"));
    }

    #[test]
    fn exports_lossless_webp_and_jpeg_with_quality_and_name_pattern() {
        let dir = tempdir().unwrap();
        let src_path = dir.path().join("heroi.png");
        let out_dir = dir.path().join("out");
        fs::create_dir_all(&out_dir).unwrap();

        let original = make_pattern_image(20, 16);
        original.save(&src_path).unwrap();

        // 1) Lossless WebP with custom name pattern
        let webp_recipe = CropRecipe {
            source_path: src_path.to_string_lossy().to_string(),
            output_dir: out_dir.to_string_lossy().to_string(),
            output_name: Some("Herói".to_string()),
            rotation: 0,
            flip_h: false,
            flip_v: false,
            x: 2,
            y: 2,
            width: 10,
            height: 8,
            output_format: OutputFormat::Webp,
            jpeg_quality: 90,
            name_pattern: Some("{name}_{width}x{height}".to_string()),
        };
        let webp_res = crop_and_export_png(&webp_recipe).unwrap();
        assert_eq!(webp_res.file_name, "Heroi_10x8.webp");
        let webp_img = image::open(&webp_res.output_path).unwrap().to_rgba8();
        assert_eq!(webp_img.dimensions(), (10, 8));
        for y in 0..8 {
            for x in 0..10 {
                assert_eq!(webp_img.get_pixel(x, y), original.get_pixel(x + 2, y + 2));
            }
        }

        // 2) JPEG with quality
        let jpg_recipe = CropRecipe {
            output_format: OutputFormat::Jpeg,
            jpeg_quality: 85,
            name_pattern: Some("{name}_foto".to_string()),
            ..webp_recipe
        };
        let jpg_res = crop_and_export_png(&jpg_recipe).unwrap();
        assert_eq!(jpg_res.file_name, "Heroi_foto.jpg");
        let jpg_img = image::open(&jpg_res.output_path).unwrap().to_rgba8();
        assert_eq!(jpg_img.dimensions(), (10, 8));
    }
}
