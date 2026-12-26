use crate::export::{
    apply_lossless_transform, default_jpeg_quality, naming, save_image_in_format, OutputFormat,
};
use image::{DynamicImage, ImageFormat, ImageReader};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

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

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommonBoxRecipe {
    pub source_paths: Vec<String>,
    pub output_dir: String,
    #[serde(default)]
    pub alpha_threshold: u8,
    #[serde(default)]
    pub margin: u32,
    #[serde(default)]
    pub save_json: bool,
    #[serde(default)]
    pub rotation: u16,
    #[serde(default)]
    pub flip_h: bool,
    #[serde(default)]
    pub flip_v: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommonBoxExportResult {
    pub common_bounds: TrimBounds,
    pub exported_files: Vec<String>,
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
    if !path.exists() {
        return Err(format!("Arquivo não encontrado: {}", path.display()));
    }
    let img = ImageReader::open(path)
        .map_err(|e| format!("Erro ao abrir '{}': {e}", path.display()))?
        .with_guessed_format()
        .map_err(|e| format!("Erro ao detectar formato de '{}': {e}", path.display()))?
        .decode()
        .map_err(|e| format!("Erro ao decodificar '{}': {e}", path.display()))?;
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
    save_image_in_format(&cropped, &out_path, recipe.output_format, recipe.jpeg_quality)?;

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

pub fn export_common_box(recipe: &CommonBoxRecipe) -> Result<CommonBoxExportResult, String> {
    if recipe.source_paths.is_empty() {
        return Err("Selecione pelo menos uma imagem para a caixa comum.".to_string());
    }
    let output_dir = Path::new(&recipe.output_dir);
    if !output_dir.exists() || !output_dir.is_dir() {
        return Err(format!(
            "Pasta de destino inválida: {}",
            output_dir.display()
        ));
    }

    let mut loaded: Vec<(String, DynamicImage)> = Vec::with_capacity(recipe.source_paths.len());
    let mut min_w = u32::MAX;
    let mut min_h = u32::MAX;
    let mut union_extents: Option<(u32, u32, u32, u32)> = None;

    for path_str in &recipe.source_paths {
        let path = Path::new(path_str);
        let img = load_and_transform(path, recipe.rotation, recipe.flip_h, recipe.flip_v)?;
        min_w = min_w.min(img.width());
        min_h = min_h.min(img.height());

        if let Some((lx, ly, rx, ry)) = find_raw_visible_extents(&img, recipe.alpha_threshold) {
            union_extents = Some(match union_extents {
                None => (lx, ly, rx, ry),
                Some((ux1, uy1, ux2, uy2)) => (ux1.min(lx), uy1.min(ly), ux2.max(rx), uy2.max(ry)),
            });
        }
        loaded.push((path_str.clone(), img));
    }

    let extents = union_extents.ok_or_else(|| {
        "Nenhum pixel visível encontrado nas imagens selecionadas acima do limiar.".to_string()
    })?;

    let common_bounds = apply_margin_to_extents(extents, min_w, min_h, recipe.margin);
    if common_bounds.width == 0 || common_bounds.height == 0 {
        return Err(
            "A caixa comum calculada está fora dos limites da menor imagem do lote.".to_string(),
        );
    }

    let mut exported_files = Vec::with_capacity(loaded.len());
    let mut items = Vec::with_capacity(loaded.len());

    for (path_str, img) in &loaded {
        let src_path = Path::new(path_str);
        let stem = src_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("camada");
        let out_path = naming::resolve_unique_path(output_dir, stem, "png", Some(src_path));
        let cropped = img.crop_imm(
            common_bounds.x,
            common_bounds.y,
            common_bounds.width,
            common_bounds.height,
        );
        cropped
            .save_with_format(&out_path, ImageFormat::Png)
            .map_err(|e| format!("Erro ao salvar '{}': {e}", out_path.display()))?;

        let out_name = out_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("camada.png")
            .to_string();

        items.push(TrimPositionItem {
            source_file: src_path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("camada")
                .to_string(),
            output_file: out_name,
            x: common_bounds.x,
            y: common_bounds.y,
            width: common_bounds.width,
            height: common_bounds.height,
            original_width: img.width(),
            original_height: img.height(),
        });
        exported_files.push(out_path.to_string_lossy().to_string());
    }

    let json_path = if recipe.save_json {
        let jpath = naming::resolve_unique_path(output_dir, "caixa_comum_posicoes", "json", None);
        let manifest = PositionsManifest {
            common_bounds: common_bounds.clone(),
            items,
        };
        let serialized = serde_json::to_string_pretty(&manifest)
            .map_err(|e| format!("Erro ao gerar JSON: {e}"))?;
        fs::write(&jpath, serialized).map_err(|e| format!("Erro ao salvar JSON: {e}"))?;
        Some(jpath.to_string_lossy().to_string())
    } else {
        None
    };

    Ok(CommonBoxExportResult {
        common_bounds,
        exported_files,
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
    fn common_box_keeps_two_layers_aligned_and_writes_positions_json() {
        let dir = tempdir().unwrap();
        let layer_a = dir.path().join("camada_corpo.png");
        let layer_b = dir.path().join("camada_espada.png");
        let out_dir = dir.path().join("saida");
        fs::create_dir_all(&out_dir).unwrap();

        // Both layers are 50x50
        // Layer A has pixels at (10..20, 15..30)
        let mut img_a = RgbaImage::from_pixel(50, 50, Rgba([0, 0, 0, 0]));
        for y in 15..30 {
            for x in 10..20 {
                img_a.put_pixel(x, y, Rgba([200, 50, 50, 255]));
            }
        }
        img_a.save(&layer_a).unwrap();

        // Layer B has pixels at (18..35, 10..22)
        let mut img_b = RgbaImage::from_pixel(50, 50, Rgba([0, 0, 0, 0]));
        for y in 10..22 {
            for x in 18..35 {
                img_b.put_pixel(x, y, Rgba([50, 200, 50, 255]));
            }
        }
        img_b.save(&layer_b).unwrap();

        // Union box: x=10..35 (w=25), y=10..30 (h=20)
        let recipe = CommonBoxRecipe {
            source_paths: vec![
                layer_a.to_string_lossy().to_string(),
                layer_b.to_string_lossy().to_string(),
            ],
            output_dir: out_dir.to_string_lossy().to_string(),
            alpha_threshold: 0,
            margin: 0,
            save_json: true,
            rotation: 0,
            flip_h: false,
            flip_v: false,
        };

        let res = export_common_box(&recipe).unwrap();
        assert_eq!(res.common_bounds.x, 10);
        assert_eq!(res.common_bounds.y, 10);
        assert_eq!(res.common_bounds.width, 25);
        assert_eq!(res.common_bounds.height, 20);
        assert_eq!(res.exported_files.len(), 2);

        let out_a = image::open(&res.exported_files[0]).unwrap().to_rgba8();
        let out_b = image::open(&res.exported_files[1]).unwrap().to_rgba8();
        assert_eq!(out_a.dimensions(), (25, 20));
        assert_eq!(out_b.dimensions(), (25, 20));

        // Overlap pixel (18, 15) in original -> (8, 5) in BOTH exported layers!
        assert_eq!(*out_a.get_pixel(8, 5), Rgba([200, 50, 50, 255]));
        assert_eq!(*out_b.get_pixel(8, 5), Rgba([50, 200, 50, 255]));

        // Verify JSON file exists and parses cleanly
        let json_path = res.json_path.unwrap();
        let json_text = fs::read_to_string(&json_path).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&json_text).unwrap();
        assert_eq!(parsed["commonBounds"]["x"], 10);
        assert_eq!(parsed["commonBounds"]["y"], 10);
        assert_eq!(parsed["items"].as_array().unwrap().len(), 2);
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
