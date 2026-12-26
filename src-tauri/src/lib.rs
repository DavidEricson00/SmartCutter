pub mod clipboard;
pub mod export;
pub mod formats;
pub mod sprite;
pub mod trim;

use clipboard::{AppClipboard, PasteClipboardResult};
use export::{
    BatchCropResult, BatchItemsRecipe, CropArea, CropRecipe, ExportResult, ImagePreviewResult,
    LoadedAreaJson, MultiCropRecipe, MultiCropResult, SavedAreaJson,
};
use formats::ImageInfo;
use sprite::{SpriteCountRequest, SpriteCountResult, SpriteExportResult, SpriteRecipe};
use std::path::Path;
use std::sync::Mutex;
use tauri::{Emitter, Manager};
use tauri_plugin_opener::OpenerExt;
use trim::{TrimBounds, TrimExportResult, TrimRecipe};

struct LaunchFiles(Mutex<Vec<String>>);

fn extract_image_args<I: IntoIterator<Item = String>>(args: I) -> Vec<String> {
    args.into_iter()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .filter(|arg| Path::new(arg).is_file())
        .collect()
}

#[tauri::command]
fn get_launch_files(state: tauri::State<LaunchFiles>) -> Vec<String> {
    let mut guard = state.0.lock().unwrap();
    std::mem::take(&mut *guard)
}

#[tauri::command]
fn inspect_image(path: String) -> Result<ImageInfo, String> {
    formats::inspect_image(Path::new(&path))
}

#[tauri::command]
fn export_crop_png(recipe: CropRecipe) -> Result<ExportResult, String> {
    export::crop_and_export_png(&recipe)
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
async fn count_sprite_cells(request: SpriteCountRequest) -> Result<SpriteCountResult, String> {
    tauri::async_runtime::spawn_blocking(move || sprite::count_sprite_cells(&request))
        .await
        .map_err(|e| format!("Erro ao contar células: {e}"))?
}

#[tauri::command]
async fn export_sprite_sheet(recipe: SpriteRecipe) -> Result<SpriteExportResult, String> {
    tauri::async_runtime::spawn_blocking(move || sprite::export_sprite_sheet(&recipe))
        .await
        .map_err(|e| format!("Erro ao exportar grade de sprites: {e}"))?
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
async fn preview_crop_area(
    source_path: String,
    rotation: u16,
    flip_h: bool,
    flip_v: bool,
    area: CropArea,
    max_dim: Option<u32>,
) -> Result<ImagePreviewResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let img = formats::open_image_oriented(Path::new(&source_path))?;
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
async fn paste_clipboard_image(
    clipboard: tauri::State<'_, AppClipboard>,
) -> Result<PasteClipboardResult, String> {
    let cb = clipboard.inner().clone();
    tauri::async_runtime::spawn_blocking(move || clipboard::paste_clipboard_images(&cb))
        .await
        .map_err(|e| format!("Erro ao colar da área de transferência: {e}"))?
}

#[tauri::command]
async fn copy_crop_to_clipboard(
    clipboard: tauri::State<'_, AppClipboard>,
    source_path: String,
    rotation: u16,
    flip_h: bool,
    flip_v: bool,
    area: CropArea,
) -> Result<(u32, u32), String> {
    let cb = clipboard.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        clipboard::copy_crop_to_clipboard(
            &cb,
            Path::new(&source_path),
            rotation,
            flip_h,
            flip_v,
            &area,
        )
    })
    .await
    .map_err(|e| format!("Erro ao copiar imagem: {e}"))?
}

#[tauri::command]
fn open_folder(app: tauri::AppHandle, path: String) -> Result<(), String> {
    app.opener()
        .open_path(path, None::<&str>)
        .map_err(|e| format!("Erro ao abrir pasta: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_files = extract_image_args(std::env::args());

    tauri::Builder::default()
        .manage(LaunchFiles(Mutex::new(initial_files)))
        .manage(AppClipboard::default())
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let files = extract_image_args(argv);
            if !files.is_empty() {
                let _ = app.emit("open-files", files);
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            get_launch_files,
            inspect_image,
            export_crop_png,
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
            paste_clipboard_image,
            copy_crop_to_clipboard,
            open_folder
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
