use image::ImageReader;
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageInfo {
    pub path: String,
    pub file_name: String,
    pub stem: String,
    pub width: u32,
    pub height: u32,
    pub format: String,
}

pub fn inspect_image(path: &Path) -> Result<ImageInfo, String> {
    if !path.exists() {
        return Err(format!("Arquivo não encontrado: {}", path.display()));
    }

    let reader = ImageReader::open(path)
        .map_err(|e| format!("Não foi possível abrir o arquivo: {e}"))?
        .with_guessed_format()
        .map_err(|e| format!("Não foi possível identificar o formato da imagem: {e}"))?;

    let format = reader
        .format()
        .map(|f| format!("{f:?}").to_uppercase())
        .unwrap_or_else(|| "UNKNOWN".to_string());

    let (width, height) = reader
        .into_dimensions()
        .map_err(|e| format!("Não foi possível ler as dimensões da imagem: {e}"))?;

    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("imagem")
        .to_string();

    let stem = path
        .file_stem()
        .and_then(|n| n.to_str())
        .unwrap_or("imagem")
        .to_string();

    Ok(ImageInfo {
        path: path.to_string_lossy().to_string(),
        file_name,
        stem,
        width,
        height,
        format,
    })
}
