import { describe, expect, it } from "vitest";
import { computeSpriteGridPreview, DEFAULT_SPRITE_SETTINGS } from "./spriteMath";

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
    expect(preview.isExact).toBe(true);
    expect(preview.cells).toHaveLength(4);
    expect(preview.cells.map((c) => c.y)).toEqual([0, 16, 32, 48]);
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
    expect(preview.cells[0]).toMatchObject({ x: 6, y: 2, width: 31, height: 36 });
    expect(preview.cells[1]).toMatchObject({ x: 39, y: 2, width: 31, height: 36 });
  });
});
