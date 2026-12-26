import { describe, expect, it } from "vitest";
import {
  computeSpriteGridPreview,
  DEFAULT_SPRITE_SETTINGS,
  getSpriteCellAt,
  isSpriteGridDenseAtZoom,
  MAX_SAFE_SPRITE_CELLS,
} from "./spriteMath";

describe("sprite sheet grid math", () => {
  it("computes 4 exact 16x16 cells for a 16x64 sheet", () => {
    const preview = computeSpriteGridPreview(16, 64, {
      ...DEFAULT_SPRITE_SETTINGS,
      mode: "cell",
      cellWidth: 16,
      cellHeight: 16,
    });
    expect(preview.error).toBeNull();
    expect(preview.columns).toBe(1);
    expect(preview.rows).toBe(4);
    expect(preview.totalCells).toBe(4);
    expect(preview.isExact).toBe(true);
    expect(preview.exceedsSafeLimit).toBe(false);
    expect([0, 1, 2, 3].map((r) => getSpriteCellAt(preview, r, 0).y)).toEqual([
      0, 16, 32, 48,
    ]);
  });

  it("flags non-divisible remainder when cells do not fit evenly", () => {
    const preview = computeSpriteGridPreview(50, 34, {
      ...DEFAULT_SPRITE_SETTINGS,
      mode: "cell",
      cellWidth: 16,
      cellHeight: 16,
    });
    expect(preview.error).toBeNull();
    expect(preview.columns).toBe(3);
    expect(preview.rows).toBe(2);
    expect(preview.totalCells).toBe(6);
    expect(preview.isExact).toBe(false);
    expect(preview.remainderX).toBe(2);
    expect(preview.remainderY).toBe(2);
  });

  it("supports columns/rows mode with margin, spacing, and offset", () => {
    // 72x40 with margin=2, offset=(4,0), spacing=2, cols=2, rows=1
    // startX = 6, availW = 72 - 6 - 2 = 64 -> netW = 64 - 2 = 62 -> cellW = 31 (exact)
    // startY = 2, availH = 40 - 2 - 2 = 36 -> cellH = 36 (exact)
    const preview = computeSpriteGridPreview(72, 40, {
      ...DEFAULT_SPRITE_SETTINGS,
      mode: "grid",
      columns: 2,
      rows: 1,
      margin: 2,
      spacing: 2,
      offsetX: 4,
      offsetY: 0,
    });
    expect(preview.error).toBeNull();
    expect(preview.isExact).toBe(true);
    expect(preview.cellWidth).toBe(31);
    expect(preview.cellHeight).toBe(36);
    expect(getSpriteCellAt(preview, 0, 0)).toMatchObject({
      x: 6,
      y: 2,
      width: 31,
      height: 36,
    });
    expect(getSpriteCellAt(preview, 0, 1)).toMatchObject({
      x: 39,
      y: 2,
      width: 31,
      height: 36,
    });
  });

  it("handles 8000x8000 with small cells in O(1) and flags safe limit", () => {
    const t0 = performance.now();
    const preview16 = computeSpriteGridPreview(8000, 8000, {
      ...DEFAULT_SPRITE_SETTINGS,
      mode: "cell",
      cellWidth: 16,
      cellHeight: 16,
    });
    const preview8 = computeSpriteGridPreview(8000, 8000, {
      ...DEFAULT_SPRITE_SETTINGS,
      mode: "cell",
      cellWidth: 8,
      cellHeight: 8,
    });
    const elapsed = performance.now() - t0;

    expect(preview16.error).toBeNull();
    expect(preview16.columns).toBe(500);
    expect(preview16.rows).toBe(500);
    expect(preview16.totalCells).toBe(250_000);
    expect(preview16.exceedsSafeLimit).toBe(true);

    expect(preview8.totalCells).toBe(1_000_000);
    expect(preview8.exceedsSafeLimit).toBe(true);
    expect(elapsed).toBeLessThan(10);

    // At exactly MAX_SAFE_SPRITE_CELLS (80x80 on 8000x8000 = 100x100 = 10,000), it is allowed
    const safePreview = computeSpriteGridPreview(8000, 8000, {
      ...DEFAULT_SPRITE_SETTINGS,
      mode: "cell",
      cellWidth: 80,
      cellHeight: 80,
    });
    expect(safePreview.totalCells).toBe(MAX_SAFE_SPRITE_CELLS);
    expect(safePreview.exceedsSafeLimit).toBe(false);
    // Dense at 4% zoom (80 * 0.04 = 3.2 px < 4 px), legible at 10% zoom (8 px >= 4 px)
    expect(isSpriteGridDenseAtZoom(safePreview, 0.04)).toBe(true);
    expect(isSpriteGridDenseAtZoom(safePreview, 0.1)).toBe(false);
  });
});
