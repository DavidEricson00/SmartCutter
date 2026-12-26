pub mod export;
pub mod formats;
pub mod mask;
pub mod sprite;
pub mod trim;

use export::{
    BatchCropRecipe, BatchCropResult, BatchItemsRecipe, CropArea, CropRecipe, ExportResult,
    MultiCropRecipe, MultiCropResult, SavedAreaJson,
};
use formats::ImageInfo;
use mask::{ImagePreviewResult, MaskPreviewResult, PixelEditOp, SelectionOp};
use sprite::{SpriteCountRequest, SpriteCountResult, SpriteExportResult, SpriteRecipe};
use std::path::Path;
use trim::{TrimBounds, TrimExportResult, TrimRecipe};

#[tauri::command]
fn inspect_image(path: String) -> Result<ImageInfo, String> {
    formats::inspect_image(Path::new(&path))
}

#[tauri::command]
fn export_crop_png(recipe: CropRecipe) -> Result<ExportResult, String> {
    export::crop_and_export_png(&recipe)
}

#[tauri::command]
fn export_batch_crop_png(recipe: BatchCropRecipe) -> Result<BatchCropResult, String> {
    export::export_batch_crop_png(&recipe)
}

#[tauri::command]
fn export_multi_crop_png(recipe: MultiCropRecipe) -> Result<MultiCropResult, String> {
    export::export_multi_crop_png(&recipe)
}

#[tauri::command]
fn export_batch_items_png(recipe: BatchItemsRecipe) -> Result<BatchCropResult, String> {
    export::export_batch_items_png(&recipe)
}

#[tauri::command]
fn save_area_json(path: String, area: SavedAreaJson) -> Result<(), String> {
    export::save_area_json(Path::new(&path), &area)
}

#[tauri::command]
fn load_area_json(path: String) -> Result<SavedAreaJson, String> {
    export::load_area_json(Path::new(&path))
}

#[tauri::command]
fn sanitize_name(name: String) -> String {
    export::naming::sanitize_filename(&name)
}

#[tauri::command]
fn count_sprite_cells(request: SpriteCountRequest) -> Result<SpriteCountResult, String> {
    sprite::count_sprite_cells(&request)
}

#[tauri::command]
fn export_sprite_sheet(recipe: SpriteRecipe) -> Result<SpriteExportResult, String> {
    sprite::export_sprite_sheet(&recipe)
}

#[tauri::command]
fn compute_trim_bounds(
    source_path: String,
    rotation: u16,
    flip_h: bool,
    flip_v: bool,
    alpha_threshold: u8,
    margin: u32,
) -> Result<Option<TrimBounds>, String> {
    trim::preview_trim_bounds(
        Path::new(&source_path),
        rotation,
        flip_h,
        flip_v,
        alpha_threshold,
        margin,
    )
}

/// Computes the exact Rust-rasterized selection mask overlay (including wand, add/subtract,
/// invert with inner holes, expand/contract, and feather) on a background thread.
#[tauri::command]
async fn preview_selection_mask(
    source_path: String,
    rotation: u16,
    flip_h: bool,
    flip_v: bool,
    ops: Vec<SelectionOp>,
    inverted: bool,
    expand: i32,
    feather: f32,
    pixel_edits: Vec<PixelEditOp>,
    active: bool,
) -> Result<Option<MaskPreviewResult>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&source_path);
        let img = image::ImageReader::open(path)
            .map_err(|e| format!("Erro ao abrir imagem: {e}"))?
            .with_guessed_format()
            .map_err(|e| format!("Erro ao detectar formato: {e}"))?
            .decode()
            .map_err(|e| format!("Erro ao decodificar imagem: {e}"))?;
        let oriented = export::apply_lossless_transform(img, rotation, flip_h, flip_v)?;
        let mut rgba = oriented.to_rgba8();
        if !pixel_edits.is_empty() {
            mask::apply_pixel_edits(&mut rgba, &pixel_edits);
        }
        mask::build_selection_mask_preview(&rgba, &ops, inverted, expand, feather, active)
    })
    .await
    .map_err(|e| format!("Erro ao calcular máscara: {e}"))?
}

/// Computes the exact Rust-rendered image with non-destructive pixel edits (Erase / KeepOnly)
/// applied, so the canvas matches exported PNG pixels identically (including wand edits).
#[tauri::command]
async fn preview_edited_image(
    source_path: String,
    rotation: u16,
    flip_h: bool,
    flip_v: bool,
    pixel_edits: Vec<PixelEditOp>,
) -> Result<ImagePreviewResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&source_path);
        let img = image::ImageReader::open(path)
            .map_err(|e| format!("Erro ao abrir imagem: {e}"))?
            .with_guessed_format()
            .map_err(|e| format!("Erro ao detectar formato: {e}"))?
            .decode()
            .map_err(|e| format!("Erro ao decodificar imagem: {e}"))?;
        let oriented = export::apply_lossless_transform(img, rotation, flip_h, flip_v)?;
        let mut rgba = oriented.to_rgba8();
        mask::apply_pixel_edits(&mut rgba, &pixel_edits);
        let (width, height) = rgba.dimensions();
        let png_base64 = mask::encode_rgba_png_base64(&rgba)?;
        Ok(ImagePreviewResult {
            width,
            height,
            png_base64,
        })
    })
    .await
    .map_err(|e| format!("Erro ao gerar prévia editada: {e}"))?
}

/// Computes the exact Rust-cropped preview for the ExportModal carousel using the same
/// `extract_masked_crop` pipeline as the actual PNG export.
#[tauri::command]
async fn preview_crop_area(
    source_path: String,
    rotation: u16,
    flip_h: bool,
    flip_v: bool,
    area: CropArea,
    pixel_edits: Vec<PixelEditOp>,
    max_dim: Option<u32>,
) -> Result<ImagePreviewResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&source_path);
        let img = image::ImageReader::open(path)
            .map_err(|e| format!("Erro ao abrir imagem: {e}"))?
            .with_guessed_format()
            .map_err(|e| format!("Erro ao detectar formato: {e}"))?
            .decode()
            .map_err(|e| format!("Erro ao decodificar imagem: {e}"))?;
        let oriented = export::apply_lossless_transform(img, rotation, flip_h, flip_v)?;
        let cropped = export::extract_masked_crop(&oriented, &area, &pixel_edits)?;
        let (orig_w, orig_h) = (cropped.width(), cropped.height());
        let final_img = match max_dim {
            Some(limit) if orig_w > limit || orig_h > limit => cropped.thumbnail(limit, limit),
            _ => cropped,
        };
        let png_base64 = mask::encode_rgba_png_base64(&final_img.to_rgba8())?;
        Ok(ImagePreviewResult {
            width: orig_w,
            height: orig_h,
            png_base64,
        })
    })
    .await
    .map_err(|e| format!("Erro ao gerar prévia do recorte: {e}"))?
}

#[tauri::command]
fn export_trim_png(recipe: TrimRecipe) -> Result<TrimExportResult, String> {
    trim::export_trim_png(&recipe)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            inspect_image,
            export_crop_png,
            export_batch_crop_png,
            export_multi_crop_png,
            export_batch_items_png,
            save_area_json,
            load_area_json,
            sanitize_name,
            count_sprite_cells,
            export_sprite_sheet,
            compute_trim_bounds,
            preview_selection_mask,
            preview_edited_image,
            preview_crop_area,
            export_trim_png
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
