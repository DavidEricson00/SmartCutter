pub mod export;
pub mod formats;
pub mod sprite;
pub mod trim;

use export::{
    BatchCropRecipe, BatchCropResult, BatchItemsRecipe, CropArea, CropRecipe, ExportResult,
    ImagePreviewResult, LoadedAreaJson, MultiCropRecipe, MultiCropResult, SavedAreaJson,
};
use formats::ImageInfo;
use sprite::{SpriteCountRequest, SpriteCountResult, SpriteExportResult, SpriteRecipe};
use std::path::Path;
use tauri_plugin_opener::OpenerExt;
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
fn load_area_json(path: String) -> Result<LoadedAreaJson, String> {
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

/// Computes the exact Rust-cropped preview for the ExportModal carousel using the same
/// lossless pipeline as the actual PNG export.
#[tauri::command]
async fn preview_crop_area(
    source_path: String,
    rotation: u16,
    flip_h: bool,
    flip_v: bool,
    area: CropArea,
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
        let cropped = export::extract_rect_crop(&oriented, &area)?;
        let (orig_w, orig_h) = (cropped.width(), cropped.height());
        let final_img = match max_dim {
            Some(limit) if orig_w > limit || orig_h > limit => cropped.thumbnail(limit, limit),
            _ => cropped,
        };
        let png_base64 = export::encode_rgba_png_base64(&final_img.to_rgba8())?;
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

#[tauri::command]
fn open_folder(app: tauri::AppHandle, path: String) -> Result<(), String> {
    app.opener()
        .open_path(path, None::<&str>)
        .map_err(|e| format!("Erro ao abrir pasta: {e}"))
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
            preview_crop_area,
            export_trim_png,
            open_folder
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
