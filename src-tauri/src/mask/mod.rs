use image::{ImageFormat, Rgba, RgbaImage};
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::io::Cursor;

#[derive(Debug, Clone, Copy, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PointF {
    pub x: f32,
    pub y: f32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SelectionCombineOp {
    Replace,
    Add,
    Subtract,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum SelectionShape {
    Rect {
        x: u32,
        y: u32,
        width: u32,
        height: u32,
    },
    Ellipse {
        x: u32,
        y: u32,
        width: u32,
        height: u32,
    },
    Polygon {
        points: Vec<PointF>,
    },
    Wand {
        #[serde(rename = "seedX")]
        seed_x: u32,
        #[serde(rename = "seedY")]
        seed_y: u32,
        tolerance: u8,
        contiguous: bool,
    },
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SelectionOp {
    pub op: SelectionCombineOp,
    pub shape: SelectionShape,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PixelEditMode {
    Erase,
    KeepOnly,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PixelEditOp {
    pub mode: PixelEditMode,
    pub ops: Vec<SelectionOp>,
    #[serde(default)]
    pub inverted: bool,
    #[serde(default)]
    pub feather: f32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WandPreviewResult {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
    pub mask_png_base64: String,
}

fn fill_rect(mask: &mut [u8], img_w: u32, img_h: u32, x: u32, y: u32, w: u32, h: u32, val: u8) {
    let x1 = x.min(img_w);
    let y1 = y.min(img_h);
    let x2 = x.saturating_add(w).min(img_w);
    let y2 = y.saturating_add(h).min(img_h);
    if x1 >= x2 || y1 >= y2 {
        return;
    }
    let stride = img_w as usize;
    for row in y1..y2 {
        let start = (row as usize) * stride + (x1 as usize);
        let end = (row as usize) * stride + (x2 as usize);
        mask[start..end].fill(val);
    }
}

fn fill_ellipse(mask: &mut [u8], img_w: u32, img_h: u32, x: u32, y: u32, w: u32, h: u32, val: u8) {
    if w == 0 || h == 0 {
        return;
    }
    let rx = (w as f64) / 2.0;
    let ry = (h as f64) / 2.0;
    let cx = (x as f64) + rx;
    let cy = (y as f64) + ry;

    let x1 = x.min(img_w);
    let y1 = y.min(img_h);
    let x2 = x.saturating_add(w).min(img_w);
    let y2 = y.saturating_add(h).min(img_h);
    let stride = img_w as usize;

    for py in y1..y2 {
        let dy = ((py as f64) + 0.5 - cy) / ry;
        let dy2 = dy * dy;
        if dy2 > 1.0 {
            continue;
        }
        let row_offset = (py as usize) * stride;
        for px in x1..x2 {
            let dx = ((px as f64) + 0.5 - cx) / rx;
            if dx * dx + dy2 <= 1.0 {
                mask[row_offset + (px as usize)] = val;
            }
        }
    }
}

fn fill_polygon(mask: &mut [u8], img_w: u32, img_h: u32, points: &[PointF], val: u8) {
    if points.len() < 3 || img_w == 0 || img_h == 0 {
        return;
    }

    let mut min_y = f32::INFINITY;
    let mut max_y = f32::NEG_INFINITY;
    for p in points {
        if p.y < min_y {
            min_y = p.y;
        }
        if p.y > max_y {
            max_y = p.y;
        }
    }

    let y_start = (min_y.floor().max(0.0) as u32).min(img_h);
    let y_end = (max_y.ceil().max(0.0) as u32).min(img_h);
    let n = points.len();
    let stride = img_w as usize;
    let mut intersections: Vec<f32> = Vec::with_capacity(16);

    for py in y_start..y_end {
        let scan_y = (py as f32) + 0.5;
        intersections.clear();

        for i in 0..n {
            let p1 = points[i];
            let p2 = points[(i + 1) % n];
            let (a, b) = if p1.y < p2.y { (p1, p2) } else { (p2, p1) };
            if scan_y >= a.y && scan_y < b.y {
                let t = (scan_y - a.y) / (b.y - a.y);
                intersections.push(a.x + t * (b.x - a.x));
            }
        }

        intersections.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        let row_offset = (py as usize) * stride;

        let mut i = 0;
        while i + 1 < intersections.len() {
            let x1 = (intersections[i].ceil().max(0.0) as u32).min(img_w);
            let x2 = (intersections[i + 1].floor().max(0.0) as u32).min(img_w);
            if x1 <= x2 && x1 < img_w {
                let end = (x2 + 1).min(img_w) as usize;
                mask[row_offset + (x1 as usize)..row_offset + end].fill(val);
            }
            i += 2;
        }
    }
}

#[inline]
fn color_within_tolerance(p: &Rgba<u8>, seed: &Rgba<u8>, tolerance: u8) -> bool {
    let dr = p[0].abs_diff(seed[0]);
    let dg = p[1].abs_diff(seed[1]);
    let db = p[2].abs_diff(seed[2]);
    let da = p[3].abs_diff(seed[3]);
    dr <= tolerance && dg <= tolerance && db <= tolerance && da <= tolerance
}

fn fill_wand(
    mask: &mut [u8],
    rgba: &RgbaImage,
    seed_x: u32,
    seed_y: u32,
    tolerance: u8,
    contiguous: bool,
    val: u8,
) {
    let (w, h) = rgba.dimensions();
    if seed_x >= w || seed_y >= h {
        return;
    }
    let seed = *rgba.get_pixel(seed_x, seed_y);
    let stride = w as usize;

    if !contiguous {
        for y in 0..h {
            let row_offset = (y as usize) * stride;
            for x in 0..w {
                if color_within_tolerance(rgba.get_pixel(x, y), &seed, tolerance) {
                    mask[row_offset + (x as usize)] = val;
                }
            }
        }
        return;
    }

    let mut visited = vec![false; (w as usize) * (h as usize)];
    let mut queue = VecDeque::with_capacity(4096);
    let start_idx = (seed_y as usize) * stride + (seed_x as usize);
    visited[start_idx] = true;
    queue.push_back((seed_x, seed_y));

    while let Some((cx, cy)) = queue.pop_front() {
        let idx = (cy as usize) * stride + (cx as usize);
        mask[idx] = val;

        if cx > 0 {
            let ni = idx - 1;
            if !visited[ni] && color_within_tolerance(rgba.get_pixel(cx - 1, cy), &seed, tolerance)
            {
                visited[ni] = true;
                queue.push_back((cx - 1, cy));
            }
        }
        if cx + 1 < w {
            let ni = idx + 1;
            if !visited[ni] && color_within_tolerance(rgba.get_pixel(cx + 1, cy), &seed, tolerance)
            {
                visited[ni] = true;
                queue.push_back((cx + 1, cy));
            }
        }
        if cy > 0 {
            let ni = idx - stride;
            if !visited[ni] && color_within_tolerance(rgba.get_pixel(cx, cy - 1), &seed, tolerance)
            {
                visited[ni] = true;
                queue.push_back((cx, cy - 1));
            }
        }
        if cy + 1 < h {
            let ni = idx + stride;
            if !visited[ni] && color_within_tolerance(rgba.get_pixel(cx, cy + 1), &seed, tolerance)
            {
                visited[ni] = true;
                queue.push_back((cx, cy + 1));
            }
        }
    }
}

fn box_blur_1d_h(src: &[u8], dst: &mut [u8], w: usize, h: usize, radius: usize) {
    let win = (radius * 2 + 1) as u32;
    for y in 0..h {
        let row = y * w;
        let mut sum: u32 = 0;
        for dx in 0..=radius {
            let x = dx.min(w - 1);
            sum += src[row + x] as u32;
        }
        sum += (src[row] as u32) * (radius as u32);

        for x in 0..w {
            dst[row + x] = ((sum + win / 2) / win).min(255) as u8;
            let add_x = (x + radius + 1).min(w - 1);
            let sub_x = x.saturating_sub(radius);
            sum = sum + (src[row + add_x] as u32) - (src[row + sub_x] as u32);
        }
    }
}

fn box_blur_1d_v(src: &[u8], dst: &mut [u8], w: usize, h: usize, radius: usize) {
    let win = (radius * 2 + 1) as u32;
    for x in 0..w {
        let mut sum: u32 = 0;
        for dy in 0..=radius {
            let y = dy.min(h - 1);
            sum += src[y * w + x] as u32;
        }
        sum += (src[x] as u32) * (radius as u32);

        for y in 0..h {
            dst[y * w + x] = ((sum + win / 2) / win).min(255) as u8;
            let add_y = (y + radius + 1).min(h - 1);
            let sub_y = y.saturating_sub(radius);
            sum = sum + (src[add_y * w + x] as u32) - (src[sub_y * w + x] as u32);
        }
    }
}

fn feather_mask(mask: &mut [u8], w: u32, h: u32, radius_f: f32) {
    let radius = radius_f.round().max(0.0) as usize;
    if radius == 0 || w == 0 || h == 0 {
        return;
    }
    let wu = w as usize;
    let hu = h as usize;
    let mut temp = vec![0u8; wu * hu];

    // 3-pass separable box blur approximates a smooth Gaussian feather
    for _ in 0..3 {
        box_blur_1d_h(mask, &mut temp, wu, hu, radius);
        box_blur_1d_v(&temp, mask, wu, hu, radius);
    }
}

pub fn rasterize_mask(
    rgba: &RgbaImage,
    ops: &[SelectionOp],
    inverted: bool,
    feather: f32,
) -> Vec<u8> {
    let (w, h) = rgba.dimensions();
    let mut mask = vec![0u8; (w as usize) * (h as usize)];

    for item in ops {
        let val = match item.op {
            SelectionCombineOp::Replace => {
                mask.fill(0);
                255u8
            }
            SelectionCombineOp::Add => 255u8,
            SelectionCombineOp::Subtract => 0u8,
        };

        match &item.shape {
            SelectionShape::Rect {
                x,
                y,
                width,
                height,
            } => fill_rect(&mut mask, w, h, *x, *y, *width, *height, val),
            SelectionShape::Ellipse {
                x,
                y,
                width,
                height,
            } => fill_ellipse(&mut mask, w, h, *x, *y, *width, *height, val),
            SelectionShape::Polygon { points } => fill_polygon(&mut mask, w, h, points, val),
            SelectionShape::Wand {
                seed_x,
                seed_y,
                tolerance,
                contiguous,
            } => fill_wand(&mut mask, rgba, *seed_x, *seed_y, *tolerance, *contiguous, val),
        }
    }

    if inverted {
        for m in &mut mask {
            *m = 255 - *m;
        }
    }

    if feather > 0.0 {
        feather_mask(&mut mask, w, h, feather);
    }

    mask
}

pub fn apply_pixel_edits(rgba: &mut RgbaImage, edits: &[PixelEditOp]) {
    if edits.is_empty() {
        return;
    }
    let (w, h) = rgba.dimensions();
    let stride = w as usize;

    for edit in edits {
        let mask = rasterize_mask(rgba, &edit.ops, edit.inverted, edit.feather);
        for y in 0..h {
            let row_offset = (y as usize) * stride;
            for x in 0..w {
                let m = mask[row_offset + (x as usize)];
                let keep = match edit.mode {
                    PixelEditMode::Erase => 255 - m,
                    PixelEditMode::KeepOnly => m,
                };
                if keep == 255 {
                    continue;
                }
                let px = rgba.get_pixel_mut(x, y);
                if keep == 0 {
                    *px = Rgba([0, 0, 0, 0]);
                } else {
                    px[3] = (((px[3] as u32) * (keep as u32) + 127) / 255) as u8;
                }
            }
        }
    }
}

pub fn compute_mask_bounds(mask: &[u8], w: u32, h: u32) -> Option<(u32, u32, u32, u32)> {
    let stride = w as usize;
    let mut min_x = w;
    let mut min_y = h;
    let mut max_x = 0u32;
    let mut max_y = 0u32;
    let mut found = false;

    for y in 0..h {
        let row = (y as usize) * stride;
        for x in 0..w {
            if mask[row + (x as usize)] > 0 {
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
        Some((min_x, min_y, max_x - min_x + 1, max_y - min_y + 1))
    } else {
        None
    }
}

fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

pub fn build_wand_preview(
    rgba: &RgbaImage,
    seed_x: u32,
    seed_y: u32,
    tolerance: u8,
    contiguous: bool,
) -> Result<Option<WandPreviewResult>, String> {
    let (w, h) = rgba.dimensions();
    let ops = [SelectionOp {
        op: SelectionCombineOp::Replace,
        shape: SelectionShape::Wand {
            seed_x,
            seed_y,
            tolerance,
            contiguous,
        },
    }];
    let mask = rasterize_mask(rgba, &ops, false, 0.0);
    let Some((bx, by, bw, bh)) = compute_mask_bounds(&mask, w, h) else {
        return Ok(None);
    };

    let mut overlay = RgbaImage::from_pixel(bw, bh, Rgba([0, 0, 0, 0]));
    let stride = w as usize;
    for y in 0..bh {
        let sy = by + y;
        let row = (sy as usize) * stride;
        for x in 0..bw {
            let sx = bx + x;
            let idx = row + (sx as usize);
            if mask[idx] > 0 {
                // Highlight boundary pixels more strongly for a crisp marching-ants look
                let is_edge = sx == 0
                    || sy == 0
                    || sx + 1 == w
                    || sy + 1 == h
                    || mask[idx - 1] == 0
                    || mask[idx + 1] == 0
                    || mask[idx - stride] == 0
                    || mask[idx + stride] == 0;
                if is_edge {
                    overlay.put_pixel(x, y, Rgba([20, 115, 230, 235]));
                } else {
                    overlay.put_pixel(x, y, Rgba([56, 189, 248, 70]));
                }
            }
        }
    }

    let mut png_bytes = Vec::new();
    overlay
        .write_to(&mut Cursor::new(&mut png_bytes), ImageFormat::Png)
        .map_err(|e| format!("Erro ao gerar prévia da varinha: {e}"))?;

    Ok(Some(WandPreviewResult {
        x: bx,
        y: by,
        width: bw,
        height: bh,
        mask_png_base64: encode_base64(&png_bytes),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ellipse_mask_has_opaque_center_and_transparent_corners() {
        let img = RgbaImage::from_pixel(20, 20, Rgba([255, 0, 0, 255]));
        let ops = [SelectionOp {
            op: SelectionCombineOp::Replace,
            shape: SelectionShape::Ellipse {
                x: 0,
                y: 0,
                width: 20,
                height: 20,
            },
        }];
        let mask = rasterize_mask(&img, &ops, false, 0.0);
        assert_eq!(mask[10 * 20 + 10], 255);
        assert_eq!(mask[0], 0);
        assert_eq!(mask[19], 0);
        assert_eq!(mask[19 * 20], 0);
        assert_eq!(mask[19 * 20 + 19], 0);
    }

    #[test]
    fn polygon_mask_fills_triangle_and_supports_add_subtract_invert() {
        let img = RgbaImage::from_pixel(20, 20, Rgba([100, 100, 100, 255]));
        let ops = [
            SelectionOp {
                op: SelectionCombineOp::Replace,
                shape: SelectionShape::Polygon {
                    points: vec![
                        PointF { x: 2.0, y: 2.0 },
                        PointF { x: 18.0, y: 2.0 },
                        PointF { x: 10.0, y: 18.0 },
                    ],
                },
            },
            SelectionOp {
                op: SelectionCombineOp::Subtract,
                shape: SelectionShape::Rect {
                    x: 8,
                    y: 4,
                    width: 4,
                    height: 4,
                },
            },
        ];
        let mask = rasterize_mask(&img, &ops, false, 0.0);
        // Inside triangle, outside subtracted hole
        assert_eq!(mask[3 * 20 + 10], 255);
        // Inside subtracted hole
        assert_eq!(mask[5 * 20 + 10], 0);
        // Outside triangle
        assert_eq!(mask[17 * 20 + 1], 0);

        // Inverted flips every pixel
        let inv = rasterize_mask(&img, &ops, true, 0.0);
        assert_eq!(inv[5 * 20 + 10], 255);
        assert_eq!(inv[3 * 20 + 10], 0);
    }

    #[test]
    fn wand_contiguous_vs_non_contiguous_and_tolerance() {
        let mut img = RgbaImage::from_pixel(12, 6, Rgba([0, 0, 0, 255]));
        // Two separate blue patches separated by black
        for y in 1..5 {
            for x in 1..4 {
                img.put_pixel(x, y, Rgba([10, 20, 200, 255]));
            }
            for x in 8..11 {
                img.put_pixel(x, y, Rgba([15, 20, 195, 255]));
            }
        }

        let contig = rasterize_mask(
            &img,
            &[SelectionOp {
                op: SelectionCombineOp::Replace,
                shape: SelectionShape::Wand {
                    seed_x: 2,
                    seed_y: 2,
                    tolerance: 10,
                    contiguous: true,
                },
            }],
            false,
            0.0,
        );
        assert_eq!(contig[2 * 12 + 2], 255);
        assert_eq!(contig[2 * 12 + 9], 0); // separated patch not selected

        let global = rasterize_mask(
            &img,
            &[SelectionOp {
                op: SelectionCombineOp::Replace,
                shape: SelectionShape::Wand {
                    seed_x: 2,
                    seed_y: 2,
                    tolerance: 10,
                    contiguous: false,
                },
            }],
            false,
            0.0,
        );
        assert_eq!(global[2 * 12 + 2], 255);
        assert_eq!(global[2 * 12 + 9], 255); // second patch within tolerance=10 IS selected!
        assert_eq!(global[0], 0);
    }

    #[test]
    fn feather_softens_mask_edges_and_pixel_edits_erase_or_keep_only() {
        let mut img = RgbaImage::from_pixel(20, 20, Rgba([40, 80, 120, 255]));
        let ops = vec![SelectionOp {
            op: SelectionCombineOp::Replace,
            shape: SelectionShape::Rect {
                x: 6,
                y: 6,
                width: 8,
                height: 8,
            },
        }];

        let soft = rasterize_mask(&img, &ops, false, 2.0);
        // Boundary pixel has intermediate alpha (0 < alpha < 255)
        let edge_val = soft[6 * 20 + 6];
        assert!(edge_val > 0 && edge_val < 255, "expected soft edge, got {edge_val}");

        // Erase removes inside rect while leaving outside untouched
        apply_pixel_edits(
            &mut img,
            &[PixelEditOp {
                mode: PixelEditMode::Erase,
                ops: ops.clone(),
                inverted: false,
                feather: 0.0,
            }],
        );
        assert_eq!(img.get_pixel(8, 8)[3], 0);
        assert_eq!(*img.get_pixel(0, 0), Rgba([40, 80, 120, 255]));

        // KeepOnly leaves only inside a new rect
        let mut img2 = RgbaImage::from_pixel(20, 20, Rgba([40, 80, 120, 255]));
        apply_pixel_edits(
            &mut img2,
            &[PixelEditOp {
                mode: PixelEditMode::KeepOnly,
                ops,
                inverted: false,
                feather: 0.0,
            }],
        );
        assert_eq!(*img2.get_pixel(8, 8), Rgba([40, 80, 120, 255]));
        assert_eq!(img2.get_pixel(0, 0)[3], 0);
    }
}
