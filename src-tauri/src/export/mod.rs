pub mod naming;

use image::{DynamicImage, ImageFormat, ImageReader};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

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
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub output_path: String,
    pub file_name: String,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CropArea {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedAreaJson {
    pub areas: Vec<CropArea>,
    pub source_width: u32,
    pub source_height: u32,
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
    Multi(SavedAreaJson),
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
}

pub fn save_area_json(path: &Path, area: &SavedAreaJson) -> Result<(), String> {
    if area.areas.is_empty() || area.areas.iter().any(|a| a.width == 0 || a.height == 0) {
        return Err("Todas as áreas precisam ter largura e altura maiores que zero.".to_string());
    }
    let json = serde_json::to_string_pretty(area)
        .map_err(|e| format!("Erro ao serializar área em JSON: {e}"))?;
    fs::write(path, json).map_err(|e| format!("Erro ao salvar arquivo JSON: {e}"))
}

pub fn load_area_json(path: &Path) -> Result<SavedAreaJson, String> {
    let raw = fs::read_to_string(path)
        .map_err(|e| format!("Erro ao ler arquivo JSON: {e}"))?;
    let parsed: SavedAreaJsonInput = serde_json::from_str(&raw)
        .map_err(|e| format!("JSON de área inválido: {e}"))?;
    let area = match parsed {
        SavedAreaJsonInput::Multi(m) => m,
        SavedAreaJsonInput::Legacy(l) => SavedAreaJson {
            areas: vec![CropArea {
                x: l.x,
                y: l.y,
                width: l.width,
                height: l.height,
            }],
            source_width: l.source_width,
            source_height: l.source_height,
        },
    };
    if area.areas.is_empty() || area.areas.iter().any(|a| a.width == 0 || a.height == 0) {
        return Err("O arquivo JSON não contém áreas válidas.".to_string());
    }
    Ok(area)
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

        let cropped = oriented.crop_imm(area.x, area.y, area.width, area.height);
        let base_name = format!("{sanitized_base}_{num:03}");
        let out_path = naming::resolve_unique_path(output_dir, &base_name, "png", Some(source_path));
        cropped
            .save_with_format(&out_path, ImageFormat::Png)
            .map_err(|e| format!("Erro ao salvar PNG da área #{num}: {e}"))?;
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

    for item in &recipe.items {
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

        let cropped = oriented.crop_imm(item.x, item.y, item.width, item.height);
        let stem = src_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("corte");
        let base_name = match item.area_index {
            Some(idx) => format!("{stem}_{idx:03}"),
            None => stem.to_string(),
        };
        let out_path = naming::resolve_unique_path(output_dir, &base_name, "png", Some(src_path));
        if let Err(e) = cropped.save_with_format(&out_path, ImageFormat::Png) {
            skipped.push(BatchCropSkipped {
                source_path: item.source_path.clone(),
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
    let (img_w, img_h) = (oriented.width(), oriented.height());

    let end_x = recipe
        .x
        .checked_add(recipe.width)
        .ok_or_else(|| "Coordenada X fora dos limites.".to_string())?;
    let end_y = recipe
        .y
        .checked_add(recipe.height)
        .ok_or_else(|| "Coordenada Y fora dos limites.".to_string())?;

    if end_x > img_w || end_y > img_h {
        return Err(format!(
            "Área de corte ({}, {} + {}x{}) ultrapassa os limites da imagem ({}x{}).",
            recipe.x, recipe.y, recipe.width, recipe.height, img_w, img_h
        ));
    }

    let cropped = oriented.crop_imm(recipe.x, recipe.y, recipe.width, recipe.height);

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

    let out_path = naming::resolve_unique_path(output_dir, requested_name, "png", Some(source_path));

    cropped
        .save_with_format(&out_path, ImageFormat::Png)
        .map_err(|e| format!("Erro ao salvar PNG: {e}"))?;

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
    use std::fs;
    use tempfile::tempdir;

    fn make_pattern_image(w: u32, h: u32) -> RgbaImage {
        let mut img = RgbaImage::new(w, h);
        for y in 0..h {
            for x in 0..w {
                let r = ((x * 37 + y * 13) % 256) as u8;
                let g = ((x * 17 + y * 53) % 256) as u8;
                let b = ((x * 7 + y * 29) % 256) as u8;
                // Include semi-transparent and fully transparent pixels to guarantee no premultiplication loss
                let a = match (x + y) % 4 {
                    0 => 0,
                    1 => 64,
                    2 => 180,
                    _ => 255,
                };
                img.put_pixel(x, y, Rgba([r, g, b, a]));
            }
        }
        img
    }

    #[test]
    fn exported_pixels_are_identical_to_original_and_original_is_untouched() {
        let dir = tempdir().unwrap();
        let src_path = dir.path().join("original_teste.png");
        let out_dir = dir.path().join("saida");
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

        // Verify original file on disk was never modified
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

        // Export to the SAME folder as original with same name!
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

        // Confirm first export still has pixels from (0,0), not overwritten by (8,8)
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
    fn saves_and_loads_area_json_roundtrip_and_legacy_single_area() {
        let dir = tempdir().unwrap();
        let json_path = dir.path().join("areas_heroi.json");
        let area = SavedAreaJson {
            areas: vec![
                CropArea { x: 120, y: 80, width: 256, height: 128 },
                CropArea { x: 400, y: 200, width: 64, height: 64 },
            ],
            source_width: 1000,
            source_height: 1000,
        };
        save_area_json(&json_path, &area).unwrap();
        let loaded = load_area_json(&json_path).unwrap();
        assert_eq!(loaded, area);

        // Legacy single-area JSON continues working
        let legacy_path = dir.path().join("legacy.json");
        fs::write(
            &legacy_path,
            r#"{"x":10,"y":20,"width":30,"height":40,"sourceWidth":500,"sourceHeight":500}"#,
        )
        .unwrap();
        let loaded_legacy = load_area_json(&legacy_path).unwrap();
        assert_eq!(loaded_legacy.areas.len(), 1);
        assert_eq!(
            loaded_legacy.areas[0],
            CropArea { x: 10, y: 20, width: 30, height: 40 }
        );
        assert_eq!(loaded_legacy.source_width, 500);
        assert_eq!(loaded_legacy.source_height, 500);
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
                CropArea { x: 0, y: 0, width: 10, height: 10 },
                CropArea { x: 12, y: 8, width: 14, height: 12 },
                CropArea { x: 25, y: 20, width: 10, height: 15 },
            ],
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

        // Second export never overwrites first files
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
            items: vec![
                BatchCropItem {
                    source_path: valid1.to_string_lossy().to_string(),
                    x: 5,
                    y: 5,
                    width: 10,
                    height: 10,
                    area_index: None,
                },
                BatchCropItem {
                    source_path: invalid.to_string_lossy().to_string(),
                    x: 5,
                    y: 5,
                    width: 10,
                    height: 10,
                    area_index: None,
                },
                BatchCropItem {
                    source_path: valid2.to_string_lossy().to_string(),
                    x: 10,
                    y: 10,
                    width: 20,
                    height: 20,
                    area_index: None,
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
}
