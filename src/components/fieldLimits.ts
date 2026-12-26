import type { Rect, Size } from "../tools/rectangle/rectMath";
import type { SpriteSettings } from "../tools/sprite/spriteMath";

export interface NumericRange {
  min: number;
  max: number;
}

export interface RectFieldLimits {
  x: NumericRange;
  y: NumericRange;
  width: NumericRange;
  height: NumericRange;
}

export interface SpriteFieldLimits {
  cellWidth: NumericRange;
  cellHeight: NumericRange;
  columns: NumericRange;
  rows: NumericRange;
  margin: NumericRange;
  spacing: NumericRange;
  offsetX: NumericRange;
  offsetY: NumericRange;
}

export interface TrimFieldLimits {
  alphaThreshold: NumericRange;
  margin: NumericRange;
}

/**
 * Computes exact dynamic bounds for rectangular selection fields (X, Y, W, H)
 * from the oriented image dimensions and current selection values.
 */
export function computeRectFieldLimits(
  imageSize: Size | null,
  selection: Rect | null
): RectFieldLimits {
  if (!imageSize || imageSize.width <= 0 || imageSize.height <= 0) {
    return {
      x: { min: 0, max: 0 },
      y: { min: 0, max: 0 },
      width: { min: 1, max: 1 },
      height: { min: 1, max: 1 },
    };
  }
  const x = selection ? Math.max(0, Math.min(selection.x, imageSize.width - 1)) : 0;
  const y = selection ? Math.max(0, Math.min(selection.y, imageSize.height - 1)) : 0;
  const w = selection ? Math.max(1, Math.min(selection.width, imageSize.width)) : 1;
  const h = selection ? Math.max(1, Math.min(selection.height, imageSize.height)) : 1;

  return {
    x: { min: 0, max: Math.max(0, imageSize.width - w) },
    y: { min: 0, max: Math.max(0, imageSize.height - h) },
    width: { min: 1, max: Math.max(1, imageSize.width - x) },
    height: { min: 1, max: Math.max(1, imageSize.height - y) },
  };
}

/**
 * Computes dynamic bounds for all Sprite Grid numeric fields based on
 * the oriented image size and the current margin/offset/grid settings.
 */
export function computeSpriteFieldLimits(
  imageSize: Size | null,
  sprite: SpriteSettings
): SpriteFieldLimits {
  const imgW = imageSize ? Math.max(1, imageSize.width) : 256;
  const imgH = imageSize ? Math.max(1, imageSize.height) : 256;

  const availW = Math.max(1, imgW - 2 * sprite.margin - sprite.offsetX);
  const availH = Math.max(1, imgH - 2 * sprite.margin - sprite.offsetY);

  const maxMargin = Math.max(
    0,
    Math.floor((Math.min(imgW - sprite.offsetX, imgH - sprite.offsetY) - 1) / 2)
  );
  const maxOffsetX = Math.max(0, imgW - 2 * sprite.margin - 1);
  const maxOffsetY = Math.max(0, imgH - 2 * sprite.margin - 1);

  let maxSpacing = Math.max(0, Math.min(availW, availH) - 1);
  if (sprite.mode === "grid") {
    if (sprite.columns > 1) {
      maxSpacing = Math.min(
        maxSpacing,
        Math.max(0, Math.floor((availW - sprite.columns) / (sprite.columns - 1)))
      );
    }
    if (sprite.rows > 1) {
      maxSpacing = Math.min(
        maxSpacing,
        Math.max(0, Math.floor((availH - sprite.rows) / (sprite.rows - 1)))
      );
    }
  }

  return {
    cellWidth: { min: 1, max: availW },
    cellHeight: { min: 1, max: availH },
    columns: { min: 1, max: Math.max(1, Math.min(256, availW)) },
    rows: { min: 1, max: Math.max(1, Math.min(256, availH)) },
    margin: { min: 0, max: maxMargin },
    spacing: { min: 0, max: maxSpacing },
    offsetX: { min: 0, max: maxOffsetX },
    offsetY: { min: 0, max: maxOffsetY },
  };
}

/**
 * Computes dynamic bounds for Tight Trim fields.
 */
export function computeTrimFieldLimits(imageSize: Size | null): TrimFieldLimits {
  const maxMargin = imageSize
    ? Math.max(0, Math.min(256, Math.floor(Math.min(imageSize.width, imageSize.height) / 2)))
    : 256;
  return {
    alphaThreshold: { min: 0, max: 254 },
    margin: { min: 0, max: maxMargin },
  };
}
