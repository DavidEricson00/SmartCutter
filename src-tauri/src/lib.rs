pub mod export;
pub mod formats;

use export::{CropRecipe, ExportResult};
use formats::ImageInfo;
use std::path::Path;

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            inspect_image,
            export_crop_png,
            sanitize_name
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
