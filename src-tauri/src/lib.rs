pub mod export;
pub mod formats;
pub mod mask;
pub mod sprite;
pub mod trim;

use export::{
    BatchCropRecipe, BatchCropResult, BatchItemsRecipe, CropRecipe, ExportResult, MultiCropRecipe,
    MultiCropResult, SavedAreaJson,
};
use formats::ImageInfo;
use mask::WandPreviewResult;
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

#[tauri::command]
async fn preview_wand_selection(
    source_path: String,
    rotation: u16,
    flip_h: bool,
    flip_v: bool,
    seed_x: u32,
    seed_y: u32,
    tolerance: u8,
    contiguous: bool,
) -> Result<Option<WandPreviewResult>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&source_path);
        let img = image::ImageReader::open(path)
            .map_err(|e| format!("Erro ao abrir imagem: {e}"))?
            .with_guessed_format()
            .map_err(|e| format!("Erro ao detectar formato: {e}"))?
            .decode()
            .map_err(|e| format!("Erro ao decodificar imagem: {e}"))?;
        let oriented = export::apply_lossless_transform(img, rotation, flip_h, flip_v)?;
        let rgba = oriented.to_rgba8();
        mask::build_wand_preview(&rgba, seed_x, seed_y, tolerance, contiguous)
    })
    .await
    .map_err(|e| format!("Erro ao executar varinha mágica: {e}"))?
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
            preview_wand_selection,
            export_trim_png
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
