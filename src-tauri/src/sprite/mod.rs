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

pub const MAX_SAFE_SPRITE_CELLS: usize = 10_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SpriteGridMode {
    Cell,
    Grid,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpriteRecipe {
    pub source_path: String,
    pub output_dir: String,
    pub output_name: Option<String>,
    pub rotation: u16,
    #[serde(default)]
    pub flip_h: bool,
    #[serde(default)]
    pub flip_v: bool,
    pub mode: SpriteGridMode,
    pub cell_width: u32,
    pub cell_height: u32,
    pub columns: u32,
    pub rows: u32,
    #[serde(default)]
    pub margin: u32,
    #[serde(default)]
    pub spacing: u32,
    #[serde(default)]
    pub offset_x: u32,
    #[serde(default)]
    pub offset_y: u32,
    #[serde(default)]
    pub skip_empty: bool,
    #[serde(default)]
    pub output_format: OutputFormat,
    #[serde(default = "default_jpeg_quality")]
    pub jpeg_quality: u8,
    #[serde(default)]
    pub name_pattern: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpriteCell {
    pub index: u32,
    pub row: u32,
    pub col: u32,
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpriteGridLayout {
    pub cells: Vec<SpriteCell>,
    pub columns: u32,
    pub rows: u32,
    pub cell_width: u32,
    pub cell_height: u32,
    pub remainder_x: u32,
    pub remainder_y: u32,
    pub is_exact: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpriteExportResult {
    pub output_subfolder: String,
    pub exported_files: Vec<String>,
    pub exported_count: usize,
    pub skipped_count: usize,
    pub columns: u32,
    pub rows: u32,
    pub cell_width: u32,
    pub cell_height: u32,
    pub cancelled: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpriteCountRequest {
    pub source_path: String,
    pub rotation: u16,
    #[serde(default)]
    pub flip_h: bool,
    #[serde(default)]
    pub flip_v: bool,
    pub mode: SpriteGridMode,
    pub cell_width: u32,
    pub cell_height: u32,
    pub columns: u32,
    pub rows: u32,
    #[serde(default)]
    pub margin: u32,
    #[serde(default)]
    pub spacing: u32,
    #[serde(default)]
    pub offset_x: u32,
    #[serde(default)]
    pub offset_y: u32,
    #[serde(default)]
    pub skip_empty: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpriteCountResult {
    pub total_cells: usize,
    pub non_empty_cells: usize,
    pub skipped_cells: usize,
}

pub fn count_sprite_cells(req: &SpriteCountRequest) -> Result<SpriteCountResult, String> {
    let source_path = Path::new(&req.source_path);
    if !source_path.exists() {
        return Err(format!(
            "Arquivo original não encontrado: {}",
            source_path.display()
        ));
    }
    let img: DynamicImage = open_image_oriented(source_path)?;

    let oriented = apply_lossless_transform(img, req.rotation, req.flip_h, req.flip_v)?;
    let layout = compute_sprite_grid(
        oriented.width(),
        oriented.height(),
        req.mode,
        req.cell_width,
        req.cell_height,
        req.columns,
        req.rows,
        req.margin,
        req.spacing,
        req.offset_x,
        req.offset_y,
    )?;

    let total_cells = layout.cells.len();
    if !req.skip_empty {
        return Ok(SpriteCountResult {
            total_cells,
            non_empty_cells: total_cells,
            skipped_cells: 0,
        });
    }

    let rgba = oriented.to_rgba8();
    let mut skipped_cells = 0usize;
    for cell in &layout.cells {
        if is_cell_empty(&rgba, cell) {
            skipped_cells += 1;
        }
    }

    Ok(SpriteCountResult {
        total_cells,
        non_empty_cells: total_cells - skipped_cells,
        skipped_cells,
    })
}

pub fn compute_sprite_grid(
    img_w: u32,
    img_h: u32,
    mode: SpriteGridMode,
    cell_width: u32,
    cell_height: u32,
    columns: u32,
    rows: u32,
    margin: u32,
    spacing: u32,
    offset_x: u32,
    offset_y: u32,
) -> Result<SpriteGridLayout, String> {
    let start_x = margin.saturating_add(offset_x);
    let start_y = margin.saturating_add(offset_y);

    if start_x.saturating_add(margin) >= img_w || start_y.saturating_add(margin) >= img_h {
        return Err("Margem e deslocamento excedem o tamanho da imagem.".to_string());
    }

    let avail_w = img_w - start_x - margin;
    let avail_h = img_h - start_y - margin;

    let (cols, rws, cw, ch, rem_x, rem_y) = match mode {
        SpriteGridMode::Cell => {
            if cell_width == 0 || cell_height == 0 {
                return Err("Largura e altura da célula devem ser maiores que zero.".to_string());
            }
            let step_x = cell_width.saturating_add(spacing);
            let step_y = cell_height.saturating_add(spacing);
            let cols = if avail_w >= cell_width {
                1 + (avail_w - cell_width) / step_x
            } else {
                0
            };
            let rws = if avail_h >= cell_height {
                1 + (avail_h - cell_height) / step_y
            } else {
                0
            };
            let used_w = if cols > 0 {
                cols * cell_width + (cols - 1) * spacing
            } else {
                0
            };
            let used_h = if rws > 0 {
                rws * cell_height + (rws - 1) * spacing
            } else {
                0
            };
            (
                cols,
                rws,
                cell_width,
                cell_height,
                avail_w.saturating_sub(used_w),
                avail_h.saturating_sub(used_h),
            )
        }
        SpriteGridMode::Grid => {
            if columns == 0 || rows == 0 {
                return Err("Colunas e linhas devem ser maiores que zero.".to_string());
            }
            let total_sp_x = (columns - 1).saturating_mul(spacing);
            let total_sp_y = (rows - 1).saturating_mul(spacing);
            if total_sp_x >= avail_w || total_sp_y >= avail_h {
                return Err("Espaçamento excede a área disponível da imagem.".to_string());
            }
            let net_w = avail_w - total_sp_x;
            let net_h = avail_h - total_sp_y;
            let cw = net_w / columns;
            let ch = net_h / rows;
            if cw == 0 || ch == 0 {
                return Err("Células resultantes têm tamanho zero.".to_string());
            }
            (columns, rows, cw, ch, net_w % columns, net_h % rows)
        }
    };

    if cols == 0 || rws == 0 {
        return Err("Nenhuma célula cabe na imagem com os parâmetros atuais.".to_string());
    }

    let total_cells = (cols as u64).saturating_mul(rws as u64);
    if total_cells > MAX_SAFE_SPRITE_CELLS as u64 {
        return Err(format!(
            "A grade gera {total_cells} células (limite seguro: {MAX_SAFE_SPRITE_CELLS}). Aumente o tamanho da célula ou reduza colunas e linhas."
        ));
    }

    let mut cells = Vec::with_capacity(total_cells as usize);
    let mut index = 1u32;
    for row in 0..rws {
        for col in 0..cols {
            let x = start_x + col * (cw + spacing);
            let y = start_y + row * (ch + spacing);
            cells.push(SpriteCell {
                index,
                row,
                col,
                x,
                y,
                width: cw,
                height: ch,
            });
            index += 1;
        }
    }

    Ok(SpriteGridLayout {
        cells,
        columns: cols,
        rows: rws,
        cell_width: cw,
        cell_height: ch,
        remainder_x: rem_x,
        remainder_y: rem_y,
        is_exact: rem_x == 0 && rem_y == 0,
    })
}

fn is_cell_empty(rgba: &image::RgbaImage, cell: &SpriteCell) -> bool {
    let stride = (rgba.width() as usize) * 4;
    let raw = rgba.as_raw();
    let x_start = (cell.x as usize) * 4 + 3;
    let x_end = ((cell.x + cell.width) as usize) * 4 + 3;
    for y in cell.y..(cell.y + cell.height) {
        let row_offset = (y as usize) * stride;
        let mut idx = row_offset + x_start;
        let row_end = row_offset + x_end;
        while idx < row_end {
            if raw[idx] > 0 {
                return false;
            }
            idx += 4;
        }
    }
    true
}

pub fn export_sprite_sheet(recipe: &SpriteRecipe) -> Result<SpriteExportResult, String> {
    let never = AtomicBool::new(false);
    export_sprite_sheet_with_control(recipe, &never, |_, _, _| {})
}

pub fn export_sprite_sheet_with_control<F>(
    recipe: &SpriteRecipe,
    cancel: &AtomicBool,
    mut on_progress: F,
) -> Result<SpriteExportResult, String>
where
    F: FnMut(usize, usize, usize),
{
    let source_path = Path::new(&recipe.source_path);
    if !source_path.exists() {
        return Err(format!(
            "Arquivo original não encontrado: {}",
            source_path.display()
        ));
    }

    let output_dir = Path::new(&recipe.output_dir);
    if !output_dir.exists() || !output_dir.is_dir() {
        return Err(format!(
            "Pasta de destino inválida: {}",
            output_dir.display()
        ));
    }

    let img: DynamicImage = open_image_oriented(source_path)?;

    let oriented = apply_lossless_transform(img, recipe.rotation, recipe.flip_h, recipe.flip_v)?;
    let layout = compute_sprite_grid(
        oriented.width(),
        oriented.height(),
        recipe.mode,
        recipe.cell_width,
        recipe.cell_height,
        recipe.columns,
        recipe.rows,
        recipe.margin,
        recipe.spacing,
        recipe.offset_x,
        recipe.offset_y,
    )?;

    let total = layout.cells.len();
    on_progress(0, total, 0);

    let default_stem = source_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("sprites");
    let requested_name = recipe
        .output_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(default_stem);
    let sanitized_base = naming::sanitize_filename(requested_name);

    let subfolder = output_dir.join(&sanitized_base);
    fs::create_dir_all(&subfolder)
        .map_err(|e| format!("Não foi possível criar a subpasta '{}': {e}", subfolder.display()))?;

    let rgba_for_empty = if recipe.skip_empty {
        Some(oriented.to_rgba8())
    } else {
        None
    };

    let mut exported_files = Vec::new();
    let mut skipped_count = 0usize;
    let mut cancelled = false;

    for (idx, cell) in layout.cells.iter().enumerate() {
        if cancel.load(Ordering::SeqCst) {
            cancelled = true;
            break;
        }
        let step_num = idx + 1;
        if let Some(ref rgba) = rgba_for_empty {
            if is_cell_empty(rgba, cell) {
                skipped_count += 1;
                on_progress(step_num, total, exported_files.len());
                continue;
            }
        }

        let cropped = oriented.crop_imm(cell.x, cell.y, cell.width, cell.height);
        let base_file_name = naming::render_name_template(
            recipe.name_pattern.as_deref(),
            &sanitized_base,
            Some(cell.index),
            Some(cell.row + 1),
            Some(cell.col + 1),
            cell.width,
            cell.height,
        );
        let out_path = naming::resolve_unique_path(
            &subfolder,
            &base_file_name,
            recipe.output_format.extension(),
            Some(source_path),
        );

        match save_image_in_format_cancellable(
            &cropped,
            &out_path,
            recipe.output_format,
            recipe.jpeg_quality,
            cancel,
        ) {
            Ok(()) => {
                exported_files.push(out_path.to_string_lossy().to_string());
                on_progress(step_num, total, exported_files.len());
            }
            Err(e) if e == EXPORT_CANCELLED_ERR => {
                cancelled = true;
                break;
            }
            Err(e) => {
                return Err(format!(
                    "Erro ao salvar sprite '{}': {e}",
                    out_path.display()
                ));
            }
        }
    }

    Ok(SpriteExportResult {
        output_subfolder: subfolder.to_string_lossy().to_string(),
        exported_count: exported_files.len(),
        exported_files,
        skipped_count,
        columns: layout.columns,
        rows: layout.rows,
        cell_width: layout.cell_width,
        cell_height: layout.cell_height,
        cancelled,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};
    use tempfile::tempdir;

    #[test]
    fn sheet_16x64_with_16x16_cells_generates_4_exact_files_in_subfolder() {
        let dir = tempdir().unwrap();
        let src_path = dir.path().join("heroi.png");
        let out_dir = dir.path().join("saida");
        fs::create_dir_all(&out_dir).unwrap();

        // Build a 16x64 vertical sprite sheet with 4 distinct 16x16 cells
        let mut sheet = RgbaImage::new(16, 64);
        let colors = [
            Rgba([255, 10, 20, 255]),
            Rgba([10, 220, 30, 255]),
            Rgba([20, 40, 250, 200]),
            Rgba([240, 200, 10, 128]),
        ];
        for (idx, color) in colors.iter().enumerate() {
            let y0 = (idx as u32) * 16;
            for y in y0..(y0 + 16) {
                for x in 0..16 {
                    sheet.put_pixel(x, y, *color);
                }
            }
        }
        sheet.save(&src_path).unwrap();

        let recipe = SpriteRecipe {
            source_path: src_path.to_string_lossy().to_string(),
            output_dir: out_dir.to_string_lossy().to_string(),
            output_name: Some("Herói Andando".to_string()),
            rotation: 0,
            flip_h: false,
            flip_v: false,
            mode: SpriteGridMode::Cell,
            cell_width: 16,
            cell_height: 16,
            columns: 1,
            rows: 4,
            margin: 0,
            spacing: 0,
            offset_x: 0,
            offset_y: 0,
            skip_empty: false,
            output_format: OutputFormat::Png,
            jpeg_quality: 90,
            name_pattern: None,
        };

        let res = export_sprite_sheet(&recipe).unwrap();
        assert_eq!(res.columns, 1);
        assert_eq!(res.rows, 4);
        assert_eq!(res.exported_count, 4);
        assert_eq!(res.skipped_count, 0);
        assert!(Path::new(&res.output_subfolder).ends_with("Heroi_Andando"));

        for (i, path) in res.exported_files.iter().enumerate() {
            let exported = image::open(path).unwrap().to_rgba8();
            assert_eq!(exported.dimensions(), (16, 16));
            assert_eq!(*exported.get_pixel(0, 0), colors[i]);
            assert_eq!(*exported.get_pixel(15, 15), colors[i]);
        }
    }

    #[test]
    fn skips_empty_cells_and_never_overwrites_on_second_export() {
        let dir = tempdir().unwrap();
        let src_path = dir.path().join("tiles.png");
        let out_dir = dir.path().join("out");
        fs::create_dir_all(&out_dir).unwrap();

        // 32x16 sheet: left 16x16 has pixels, right 16x16 is fully transparent
        let mut sheet = RgbaImage::from_pixel(32, 16, Rgba([0, 0, 0, 0]));
        sheet.put_pixel(4, 4, Rgba([99, 88, 77, 255]));
        sheet.save(&src_path).unwrap();

        let recipe = SpriteRecipe {
            source_path: src_path.to_string_lossy().to_string(),
            output_dir: out_dir.to_string_lossy().to_string(),
            output_name: Some("tiles".to_string()),
            rotation: 0,
            flip_h: false,
            flip_v: false,
            mode: SpriteGridMode::Grid,
            cell_width: 16,
            cell_height: 16,
            columns: 2,
            rows: 1,
            margin: 0,
            spacing: 0,
            offset_x: 0,
            offset_y: 0,
            skip_empty: true,
            output_format: OutputFormat::Png,
            jpeg_quality: 90,
            name_pattern: None,
        };

        let first = export_sprite_sheet(&recipe).unwrap();
        assert_eq!(first.exported_count, 1);
        assert_eq!(first.skipped_count, 1);

        let count = count_sprite_cells(&SpriteCountRequest {
            source_path: recipe.source_path.clone(),
            rotation: 0,
            flip_h: false,
            flip_v: false,
            mode: SpriteGridMode::Grid,
            cell_width: 16,
            cell_height: 16,
            columns: 2,
            rows: 1,
            margin: 0,
            spacing: 0,
            offset_x: 0,
            offset_y: 0,
            skip_empty: true,
        })
        .unwrap();
        assert_eq!(count.total_cells, 2);
        assert_eq!(count.non_empty_cells, 1);
        assert_eq!(count.skipped_cells, 1);

        let second = export_sprite_sheet(&recipe).unwrap();
        assert_eq!(second.exported_count, 1);
        assert_ne!(first.exported_files[0], second.exported_files[0]);
        assert!(Path::new(&first.exported_files[0]).exists());
        assert!(Path::new(&second.exported_files[0]).exists());
    }

    #[test]
    fn handles_margin_spacing_offset_rotation_flip_and_non_divisible_flag() {
        let layout = compute_sprite_grid(50, 30, SpriteGridMode::Cell, 16, 16, 1, 1, 2, 2, 0, 0)
            .unwrap();
        // avail_w = 50 - 4 = 46 -> 2 cells (16+2+16 = 34), remainder 12
        // avail_h = 30 - 4 = 26 -> 1 cell (16), remainder 10
        assert_eq!(layout.columns, 2);
        assert_eq!(layout.rows, 1);
        assert!(!layout.is_exact);
        assert_eq!(layout.remainder_x, 12);
        assert_eq!(layout.remainder_y, 10);

        // Verify rotation + flipH on 16x64 sheet rotated 90° CW -> 64x16 horizontal
        let dir = tempdir().unwrap();
        let src_path = dir.path().join("rot_sheet.png");
        let out_dir = dir.path().join("out");
        fs::create_dir_all(&out_dir).unwrap();

        let mut sheet = RgbaImage::from_pixel(16, 64, Rgba([0, 0, 0, 0]));
        // Put marker in the very first 16x16 cell (top of vertical sheet)
        sheet.put_pixel(0, 0, Rgba([123, 45, 67, 255]));
        sheet.save(&src_path).unwrap();

        // After rotate90 (64x16): top cell moves to rightmost cell (col 3).
        // After flipH: rightmost cell mirrors back to leftmost cell (col 0)!
        let recipe = SpriteRecipe {
            source_path: src_path.to_string_lossy().to_string(),
            output_dir: out_dir.to_string_lossy().to_string(),
            output_name: Some("rot_flip".to_string()),
            rotation: 90,
            flip_h: true,
            flip_v: false,
            mode: SpriteGridMode::Cell,
            cell_width: 16,
            cell_height: 16,
            columns: 4,
            rows: 1,
            margin: 0,
            spacing: 0,
            offset_x: 0,
            offset_y: 0,
            skip_empty: false,
            output_format: OutputFormat::Png,
            jpeg_quality: 90,
            name_pattern: None,
        };
        let res = export_sprite_sheet(&recipe).unwrap();
        assert_eq!(res.columns, 4);
        assert_eq!(res.rows, 1);
        let cell0 = image::open(&res.exported_files[0]).unwrap().to_rgba8();
        assert_eq!(*cell0.get_pixel(0, 0), Rgba([123, 45, 67, 255]));
    }

    #[test]
    fn rejects_excessive_cell_count_on_8000x8000_without_allocating_cells() {
        let err = compute_sprite_grid(
            8000,
            8000,
            SpriteGridMode::Cell,
            16,
            16,
            1,
            1,
            0,
            0,
            0,
            0,
        )
        .unwrap_err();
        assert!(err.contains("250000"));
        assert!(err.contains("10000"));

        // Exactly at the safe limit (80x80 on 8000x8000 = 10,000 cells) succeeds
        let ok = compute_sprite_grid(
            8000,
            8000,
            SpriteGridMode::Cell,
            80,
            80,
            1,
            1,
            0,
            0,
            0,
            0,
        )
        .unwrap();
        assert_eq!(ok.cells.len(), MAX_SAFE_SPRITE_CELLS);
    }

    #[test]
    fn cancelling_sprite_export_stops_cleanly_without_partial_files() {
        let dir = tempdir().unwrap();
        let src_path = dir.path().join("sheet.png");
        let out_dir = dir.path().join("out");
        fs::create_dir_all(&out_dir).unwrap();

        RgbaImage::from_pixel(16, 64, Rgba([10, 140, 220, 255]))
            .save(&src_path)
            .unwrap();

        let recipe = SpriteRecipe {
            source_path: src_path.to_string_lossy().to_string(),
            output_dir: out_dir.to_string_lossy().to_string(),
            output_name: Some("sheet".to_string()),
            rotation: 0,
            flip_h: false,
            flip_v: false,
            mode: SpriteGridMode::Cell,
            cell_width: 16,
            cell_height: 16,
            columns: 1,
            rows: 4,
            margin: 0,
            spacing: 0,
            offset_x: 0,
            offset_y: 0,
            skip_empty: false,
            output_format: OutputFormat::Png,
            jpeg_quality: 90,
            name_pattern: None,
        };

        let cancel = AtomicBool::new(false);
        let res = export_sprite_sheet_with_control(&recipe, &cancel, |_cur, _tot, exported| {
            if exported >= 2 {
                cancel.store(true, Ordering::SeqCst);
            }
        })
        .unwrap();

        assert!(res.cancelled);
        assert_eq!(res.exported_count, 2);
        let entries: Vec<_> = fs::read_dir(&res.output_subfolder)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().to_string())
            .collect();
        assert_eq!(entries.len(), 2);
        assert!(entries.iter().all(|name| !name.starts_with(".smartcutter_tmp_")));
    }
}
