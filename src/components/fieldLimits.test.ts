import { describe, expect, it } from "vitest";
import { DEFAULT_SPRITE_SETTINGS } from "../tools/sprite/spriteMath";
import {
  computeRectFieldLimits,
  computeSpriteFieldLimits,
  computeTrimFieldLimits,
} from "./fieldLimits";

describe("dynamic numeric field limits", () => {
  it("computes rectangle X, Y, W, H limits from image size and current selection", () => {
    const limits = computeRectFieldLimits(
      { width: 1000, height: 800 },
      { x: 200, y: 150, width: 300, height: 250 }
    );
    // X can slide up to 1000 - 300 = 700; Y up to 800 - 250 = 550
    expect(limits.x).toEqual({ min: 0, max: 700 });
    expect(limits.y).toEqual({ min: 0, max: 550 });
    // W can grow up to 1000 - 200 = 800; H up to 800 - 150 = 650
    expect(limits.width).toEqual({ min: 1, max: 800 });
    expect(limits.height).toEqual({ min: 1, max: 650 });

    // Without image
    expect(computeRectFieldLimits(null, null)).toEqual({
      x: { min: 0, max: 0 },
      y: { min: 0, max: 0 },
      width: { min: 1, max: 1 },
      height: { min: 1, max: 1 },
    });
  });

  it("computes sprite grid limits dynamically from image size, margin, offsets, and grid mode", () => {
    const cellLimits = computeSpriteFieldLimits(
      { width: 200, height: 100 },
      {
        ...DEFAULT_SPRITE_SETTINGS,
        mode: "cell",
        margin: 10,
        offsetX: 20,
        offsetY: 5,
      }
    );
    // availW = 200 - 20 - 20 = 160; availH = 100 - 20 - 5 = 75
    expect(cellLimits.cellWidth).toEqual({ min: 1, max: 160 });
    expect(cellLimits.cellHeight).toEqual({ min: 1, max: 75 });
    // maxMargin = floor((min(200-20, 100-5) - 1) / 2) = floor(94 / 2) = 47
    expect(cellLimits.margin).toEqual({ min: 0, max: 47 });
    // maxOffsetX = 200 - 20 - 1 = 179; maxOffsetY = 100 - 20 - 1 = 79
    expect(cellLimits.offsetX).toEqual({ min: 0, max: 179 });
    expect(cellLimits.offsetY).toEqual({ min: 0, max: 79 });

    // In grid mode with 4 columns and 4 rows on 100x100:
    // maxSpacing <= floor((100 - 4) / 3) = 32
    const gridLimits = computeSpriteFieldLimits(
      { width: 100, height: 100 },
      {
        ...DEFAULT_SPRITE_SETTINGS,
        mode: "grid",
        columns: 4,
        rows: 4,
        margin: 0,
        offsetX: 0,
        offsetY: 0,
      }
    );
    expect(gridLimits.columns).toEqual({ min: 1, max: 100 });
    expect(gridLimits.rows).toEqual({ min: 1, max: 100 });
    expect(gridLimits.spacing).toEqual({ min: 0, max: 32 });

    // Large 4K image caps columns/rows slider at 256 for usability
    const largeLimits = computeSpriteFieldLimits(
      { width: 4096, height: 2048 },
      DEFAULT_SPRITE_SETTINGS
    );
    expect(largeLimits.columns).toEqual({ min: 1, max: 256 });
    expect(largeLimits.rows).toEqual({ min: 1, max: 256 });
  });

  it("computes tight trim alpha threshold and margin limits", () => {
    expect(computeTrimFieldLimits({ width: 80, height: 120 })).toEqual({
      alphaThreshold: { min: 0, max: 254 },
      margin: { min: 0, max: 40 },
    });
    expect(computeTrimFieldLimits({ width: 2000, height: 2000 })).toEqual({
      alphaThreshold: { min: 0, max: 254 },
      margin: { min: 0, max: 256 },
    });
  });
});
