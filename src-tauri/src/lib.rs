pub mod export;
pub mod formats;
pub mod sprite;
pub mod trim;

use export::{CropRecipe, ExportResult};
use formats::ImageInfo;
use sprite::{SpriteExportResult, SpriteRecipe};
use std::path::Path;
use trim::{CommonBoxExportResult, CommonBoxRecipe, TrimBounds, TrimExportResult, TrimRecipe};

#[tauri::command]
fn inspect_image(path: String) -> Result<ImageInfo, String> {
    formats::inspect_image(Path::new(&path))
}

#[tauri::command]
fn export_crop_png(recipe: CropRecipe) -> Result<ExportResult, String> {
    export::crop_and_export_png(&recipe)
}

#[tauri::command]
fn sanitize_name(name: String) -> String {
    export::naming::sanitize_filename(&name)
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
fn export_trim_png(recipe: TrimRecipe) -> Result<TrimExportResult, String> {
    trim::export_trim_png(&recipe)
}

#[tauri::command]
fn export_common_box(recipe: CommonBoxRecipe) -> Result<CommonBoxExportResult, String> {
    trim::export_common_box(&recipe)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            inspect_image,
            export_crop_png,
            sanitize_name,
            export_sprite_sheet,
            compute_trim_bounds,
            export_trim_png,
            export_common_box
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
