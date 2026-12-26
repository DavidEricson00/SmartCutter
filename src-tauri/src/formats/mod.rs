use image::metadata::Orientation;
use image::{DynamicImage, ImageDecoder, ImageReader};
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

/// Opens an image from disk and automatically applies any EXIF orientation tag
/// so pixels match how modern viewers and WebViews display the photo.
pub fn open_image_oriented(path: &Path) -> Result<DynamicImage, String> {
    if !path.exists() {
        return Err(format!("Arquivo não encontrado: {}", path.display()));
    }

    let reader = ImageReader::open(path)
        .map_err(|e| format!("Não foi possível abrir o arquivo: {e}"))?
        .with_guessed_format()
        .map_err(|e| format!("Não foi possível identificar o formato da imagem: {e}"))?;

    let mut decoder = reader
        .into_decoder()
        .map_err(|e| format!("Erro ao decodificar imagem: {e}"))?;

    let orientation = decoder.orientation().unwrap_or(Orientation::NoTransforms);
    let mut img = DynamicImage::from_decoder(decoder)
        .map_err(|e| format!("Erro ao ler pixels da imagem: {e}"))?;

    if orientation != Orientation::NoTransforms {
        img.apply_orientation(orientation);
    }

    Ok(img)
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

    let mut decoder = reader
        .into_decoder()
        .map_err(|e| format!("Não foi possível ler os dados da imagem: {e}"))?;

    let (raw_w, raw_h) = decoder.dimensions();
    let orientation = decoder.orientation().unwrap_or(Orientation::NoTransforms);
    let (width, height) = match orientation {
        Orientation::Rotate90
        | Orientation::Rotate270
        | Orientation::Rotate90FlipH
        | Orientation::Rotate270FlipH => (raw_h, raw_w),
        _ => (raw_w, raw_h),
    };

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

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageFormat, Rgba, RgbaImage};
    use tempfile::tempdir;

    #[test]
    fn inspects_and_opens_all_supported_input_formats() {
        let dir = tempdir().unwrap();
        let img = RgbaImage::from_pixel(16, 16, Rgba([40, 120, 220, 255]));
        let dyn_img = DynamicImage::ImageRgba8(img);

        let cases = [
            ("sample.png", ImageFormat::Png, "PNG"),
            ("sample.jpg", ImageFormat::Jpeg, "JPEG"),
            ("sample.webp", ImageFormat::WebP, "WEBP"),
            ("sample.bmp", ImageFormat::Bmp, "BMP"),
            ("sample.tiff", ImageFormat::Tiff, "TIFF"),
            ("sample.gif", ImageFormat::Gif, "GIF"),
            ("sample.ico", ImageFormat::Ico, "ICO"),
        ];

        for (file_name, fmt, expected_fmt) in cases {
            let p = dir.path().join(file_name);
            if fmt == ImageFormat::Jpeg {
                DynamicImage::ImageRgb8(dyn_img.to_rgb8())
                    .save_with_format(&p, fmt)
                    .unwrap();
            } else {
                dyn_img.save_with_format(&p, fmt).unwrap();
            }

            let info = inspect_image(&p).unwrap();
            assert_eq!(info.width, 16, "width mismatch for {file_name}");
            assert_eq!(info.height, 16, "height mismatch for {file_name}");
            assert_eq!(info.format, expected_fmt);

            let opened = open_image_oriented(&p).unwrap();
            assert_eq!(opened.width(), 16);
            assert_eq!(opened.height(), 16);
        }
    }
}
