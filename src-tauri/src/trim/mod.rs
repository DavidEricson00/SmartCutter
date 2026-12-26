use crate::export::{
    apply_lossless_transform, default_jpeg_quality, naming, save_image_in_format_cancellable,
    OutputFormat, EXPORT_CANCELLED_ERR,
};
use crate::formats::open_image_oriented;
use image::DynamicImage;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrimBounds {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
    pub image_width: u32,
    pub image_height: u32,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrimRecipe {
    pub source_path: String,
    pub output_dir: String,
    pub output_name: Option<String>,
    pub rotation: u16,
    #[serde(default)]
    pub flip_h: bool,
    #[serde(default)]
    pub flip_v: bool,
    #[serde(default)]
    pub alpha_threshold: u8,
    #[serde(default)]
    pub margin: u32,
    #[serde(default)]
    pub save_json: bool,
    #[serde(default)]
    pub output_format: OutputFormat,
    #[serde(default = "default_jpeg_quality")]
    pub jpeg_quality: u8,
    #[serde(default)]
    pub name_pattern: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrimPositionItem {
    pub source_file: String,
    pub output_file: String,
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
    pub original_width: u32,
    pub original_height: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrimExportResult {
    pub output_path: String,
    pub file_name: String,
    pub bounds: TrimBounds,
    pub json_path: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PositionsManifest {
    common_bounds: TrimBounds,
    items: Vec<TrimPositionItem>,
}

fn find_raw_visible_extents(img: &DynamicImage, alpha_threshold: u8) -> Option<(u32, u32, u32, u32)> {
    let rgba = img.to_rgba8();
    let (w, h) = rgba.dimensions();

    let mut min_x = w;
    let mut min_y = h;
    let mut max_x = 0u32;
    let mut max_y = 0u32;
    let mut found = false;

    for y in 0..h {
        for x in 0..w {
            if rgba.get_pixel(x, y)[3] > alpha_threshold {
                if !found {
                    min_x = x;
                    max_x = x;
                    min_y = y;
                    max_y = y;
                    found = true;
                } else {
                    if x < min_x {
                        min_x = x;
                    }
                    if x > max_x {
                        max_x = x;
                    }
                    if y < min_y {
                        min_y = y;
                    }
                    if y > max_y {
                        max_y = y;
                    }
                }
            }
        }
    }

    if found {
        Some((min_x, min_y, max_x, max_y))
    } else {
        None
    }
}

fn apply_margin_to_extents(
    extents: (u32, u32, u32, u32),
    img_w: u32,
    img_h: u32,
    margin: u32,
) -> TrimBounds {
    let (min_x, min_y, max_x, max_y) = extents;
    let x1 = min_x.saturating_sub(margin);
    let y1 = min_y.saturating_sub(margin);
    let x2 = max_x.saturating_add(1).saturating_add(margin).min(img_w);
    let y2 = max_y.saturating_add(1).saturating_add(margin).min(img_h);
    TrimBounds {
        x: x1,
        y: y1,
        width: x2.saturating_sub(x1),
        height: y2.saturating_sub(y1),
        image_width: img_w,
        image_height: img_h,
    }
}

pub fn find_tight_bounds(
    img: &DynamicImage,
    alpha_threshold: u8,
    margin: u32,
) -> Option<TrimBounds> {
    let extents = find_raw_visible_extents(img, alpha_threshold)?;
    Some(apply_margin_to_extents(
        extents,
        img.width(),
        img.height(),
        margin,
    ))
}

fn load_and_transform(
    path: &Path,
    rotation: u16,
    flip_h: bool,
    flip_v: bool,
) -> Result<DynamicImage, String> {
    let img = open_image_oriented(path)?;
    apply_lossless_transform(img, rotation, flip_h, flip_v)
}

pub fn preview_trim_bounds(
    source_path: &Path,
    rotation: u16,
    flip_h: bool,
    flip_v: bool,
    alpha_threshold: u8,
    margin: u32,
) -> Result<Option<TrimBounds>, String> {
    let oriented = load_and_transform(source_path, rotation, flip_h, flip_v)?;
    Ok(find_tight_bounds(&oriented, alpha_threshold, margin))
}

pub fn export_trim_png(recipe: &TrimRecipe) -> Result<TrimExportResult, String> {
    let never = AtomicBool::new(false);
    export_trim_png_with_control(recipe, &never)
}

pub fn export_trim_png_with_control(
    recipe: &TrimRecipe,
    cancel: &AtomicBool,
) -> Result<TrimExportResult, String> {
    if cancel.load(Ordering::SeqCst) {
        return Err(EXPORT_CANCELLED_ERR.to_string());
    }
    let source_path = Path::new(&recipe.source_path);
    let output_dir = Path::new(&recipe.output_dir);
    if !output_dir.exists() || !output_dir.is_dir() {
        return Err(format!(
            "Pasta de destino inválida: {}",
            output_dir.display()
        ));
    }

    let oriented = load_and_transform(source_path, recipe.rotation, recipe.flip_h, recipe.flip_v)?;
    let bounds = find_tight_bounds(&oriented, recipe.alpha_threshold, recipe.margin)
        .ok_or_else(|| "Nenhum pixel visível encontrado acima do limiar de opacidade.".to_string())?;

    let cropped = oriented.crop_imm(bounds.x, bounds.y, bounds.width, bounds.height);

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
    save_image_in_format_cancellable(
        &cropped,
        &out_path,
        recipe.output_format,
        recipe.jpeg_quality,
        cancel,
    )?;

    let file_name = out_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("corte.png")
        .to_string();

    let json_path = if recipe.save_json {
        let json_base = format!("{requested_name}_posicoes");
        let jpath = naming::resolve_unique_path(output_dir, &json_base, "json", None);
        let manifest = PositionsManifest {
            common_bounds: bounds.clone(),
            items: vec![TrimPositionItem {
                source_file: source_path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("imagem")
                    .to_string(),
                output_file: file_name.clone(),
                x: bounds.x,
                y: bounds.y,
                width: bounds.width,
                height: bounds.height,
                original_width: bounds.image_width,
                original_height: bounds.image_height,
            }],
        };
        let serialized = serde_json::to_string_pretty(&manifest)
            .map_err(|e| format!("Erro ao gerar JSON: {e}"))?;
        fs::write(&jpath, serialized).map_err(|e| format!("Erro ao salvar JSON: {e}"))?;
        Some(jpath.to_string_lossy().to_string())
    } else {
        None
    };

    Ok(TrimExportResult {
        output_path: out_path.to_string_lossy().to_string(),
        file_name,
        bounds,
        json_path,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};
    use tempfile::tempdir;

    #[test]
    fn trims_transparent_borders_with_threshold_and_margin() {
        let dir = tempdir().unwrap();
        let src_path = dir.path().join("desenho.png");
        let out_dir = dir.path().join("out");
        fs::create_dir_all(&out_dir).unwrap();

        // 40x30 transparent canvas with a faint noise pixel (alpha=5) at (1,1)
        // and a solid 10x8 drawing at (12..22, 8..16)
        let mut img = RgbaImage::from_pixel(40, 30, Rgba([0, 0, 0, 0]));
        img.put_pixel(1, 1, Rgba([255, 255, 255, 5]));
        for y in 8..16 {
            for x in 12..22 {
                img.put_pixel(x, y, Rgba([50, 150, 220, 255]));
            }
        }
        img.save(&src_path).unwrap();

        // Threshold 10 ignores the alpha=5 pixel, margin=2 expands to (10..24, 6..18) -> 14x12
        let recipe = TrimRecipe {
            source_path: src_path.to_string_lossy().to_string(),
            output_dir: out_dir.to_string_lossy().to_string(),
            output_name: Some("Desenho Limpo".to_string()),
            rotation: 0,
            flip_h: false,
            flip_v: false,
            alpha_threshold: 10,
            margin: 2,
            save_json: true,
            output_format: OutputFormat::Png,
            jpeg_quality: 90,
            name_pattern: None,
        };

        let res = export_trim_png(&recipe).unwrap();
        assert_eq!(res.bounds.x, 10);
        assert_eq!(res.bounds.y, 6);
        assert_eq!(res.bounds.width, 14);
        assert_eq!(res.bounds.height, 12);
        assert!(res.json_path.is_some());

        let exported = image::open(&res.output_path).unwrap().to_rgba8();
        assert_eq!(exported.dimensions(), (14, 12));
        // Margin border is transparent; drawing starts at (2, 2) inside exported image
        assert_eq!(exported.get_pixel(0, 0)[3], 0);
        assert_eq!(*exported.get_pixel(2, 2), Rgba([50, 150, 220, 255]));
        assert_eq!(*exported.get_pixel(11, 9), Rgba([50, 150, 220, 255]));
    }

    #[test]
    fn trim_respects_rotation_and_flip() {
        let dir = tempdir().unwrap();
        let src_path = dir.path().join("corner.png");
        let out_dir = dir.path().join("out");
        fs::create_dir_all(&out_dir).unwrap();

        // 20x10 image with a 4x4 block at top-left (0..4, 0..4)
        let mut img = RgbaImage::from_pixel(20, 10, Rgba([0, 0, 0, 0]));
        for y in 0..4 {
            for x in 0..4 {
                img.put_pixel(x, y, Rgba([10, 20, 30, 255]));
            }
        }
        img.save(&src_path).unwrap();

        // Rotate 90 CW (10x20): block moves to top-right (6..10, 0..4)
        // Flip V: block moves to bottom-right (6..10, 16..20)
        let bounds = preview_trim_bounds(&src_path, 90, false, true, 0, 0)
            .unwrap()
            .unwrap();
        assert_eq!(bounds.x, 6);
        assert_eq!(bounds.y, 16);
        assert_eq!(bounds.width, 4);
        assert_eq!(bounds.height, 4);
    }
}
