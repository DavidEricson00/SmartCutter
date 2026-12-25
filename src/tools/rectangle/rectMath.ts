export type Rotation = 0 | 90 | 180 | 270;

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type HandleId = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export interface ModifierFlags {
  shift: boolean;
  center: boolean; // Alt by default, or Ctrl if user switched on Linux
}

export function getOrientedSize(origWidth: number, origHeight: number, rotation: Rotation): Size {
  if (rotation === 90 || rotation === 270) {
    return { width: origHeight, height: origWidth };
  }
  return { width: origWidth, height: origHeight };
}

/**
 * Konva Image placement so that the rotated image always occupies
 * [0, viewWidth] x [0, viewHeight] in world coordinates.
 */
export function getKonvaImagePlacement(
  origWidth: number,
  origHeight: number,
  rotation: Rotation
): { x: number; y: number; rotation: Rotation } {
  switch (rotation) {
    case 0:
      return { x: 0, y: 0, rotation: 0 };
    case 90:
      return { x: origHeight, y: 0, rotation: 90 };
    case 180:
      return { x: origWidth, y: origHeight, rotation: 180 };
    case 270:
      return { x: 0, y: origWidth, rotation: 270 };
  }
}

export function rotateCW(rotation: Rotation): Rotation {
  return ((rotation + 90) % 360) as Rotation;
}

export function rotateCCW(rotation: Rotation): Rotation {
  return ((rotation + 270) % 360) as Rotation;
}

/**
 * Rotates a selection rect 90° clockwise along with an image of size (viewW, viewH).
 */
export function rotateRect90CW(rect: Rect, viewW: number, viewH: number): Rect {
  void viewW;
  return {
    x: viewH - (rect.y + rect.height),
    y: rect.x,
    width: rect.height,
    height: rect.width,
  };
}

/**
 * Rotates a selection rect 90° counter-clockwise along with an image of size (viewW, viewH).
 */
export function rotateRect90CCW(rect: Rect, viewW: number, viewH: number): Rect {
  void viewH;
  return {
    x: rect.y,
    y: viewW - (rect.x + rect.width),
    width: rect.height,
    height: rect.width,
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function clampRectToBounds(rect: Rect, bounds: Size): Rect {
  const maxW = Math.max(1, Math.floor(bounds.width));
  const maxH = Math.max(1, Math.floor(bounds.height));

  let x1 = Math.round(rect.x);
  let y1 = Math.round(rect.y);
  let x2 = Math.round(rect.x + rect.width);
  let y2 = Math.round(rect.y + rect.height);

  if (x1 > x2) [x1, x2] = [x2, x1];
  if (y1 > y2) [y1, y2] = [y2, y1];

  x1 = clamp(x1, 0, maxW - 1);
  y1 = clamp(y1, 0, maxH - 1);
  x2 = clamp(x2, x1 + 1, maxW);
  y2 = clamp(y2, y1 + 1, maxH);

  return {
    x: x1,
    y: y1,
    width: x2 - x1,
    height: y2 - y1,
  };
}

/**
 * Computes a newly drawn rectangle from `anchor` to `current`.
 * - shift: perfect square
 * - center (Alt): anchor is the center
 */
export function computeDrawnRect(
  anchor: Point,
  current: Point,
  bounds: Size,
  mods: ModifierFlags
): Rect {
  let dx = current.x - anchor.x;
  let dy = current.y - anchor.y;

  if (mods.shift) {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    dx = (dx < 0 ? -1 : 1) * side;
    dy = (dy < 0 ? -1 : 1) * side;
  }

  let x1: number;
  let y1: number;
  let x2: number;
  let y2: number;

  if (mods.center) {
    const halfW = Math.abs(dx);
    const halfH = Math.abs(dy);
    x1 = anchor.x - halfW;
    x2 = anchor.x + halfW;
    y1 = anchor.y - halfH;
    y2 = anchor.y + halfH;
  } else {
    x1 = Math.min(anchor.x, anchor.x + dx);
    x2 = Math.max(anchor.x, anchor.x + dx);
    y1 = Math.min(anchor.y, anchor.y + dy);
    y2 = Math.max(anchor.y, anchor.y + dy);
  }

  return clampRectToBounds(
    { x: x1, y: y1, width: Math.max(1, x2 - x1), height: Math.max(1, y2 - y1) },
    bounds
  );
}

/**
 * Moves a rectangle by (dx, dy) while preserving its exact width & height,
 * clamped inside [0, bounds.width] x [0, bounds.height].
 */
export function moveRect(start: Rect, dx: number, dy: number, bounds: Size): Rect {
  const maxX = Math.max(0, bounds.width - start.width);
  const maxY = Math.max(0, bounds.height - start.height);
  return {
    x: clamp(Math.round(start.x + dx), 0, maxX),
    y: clamp(Math.round(start.y + dy), 0, maxY),
    width: start.width,
    height: start.height,
  };
}

/**
 * Resizes `start` rectangle by dragging `handle` to `pointer` (in oriented image pixels).
 * Supports:
 * - shift: preserve initial aspect ratio
 * - center (Alt): resize symmetrically around initial center
 * - shift + center: preserve aspect ratio around initial center
 */
export function resizeRectByHandle(
  start: Rect,
  handle: HandleId,
  pointer: Point,
  bounds: Size,
  mods: ModifierFlags
): Rect {
  const startW = Math.max(1, start.width);
  const startH = Math.max(1, start.height);
  const aspect = startW / startH;

  const left0 = start.x;
  const right0 = start.x + startW;
  const top0 = start.y;
  const bottom0 = start.y + startH;
  const cx = start.x + startW / 2;
  const cy = start.y + startH / 2;

  const hasW = handle.includes("w");
  const hasE = handle.includes("e");
  const hasN = handle.includes("n");
  const hasS = handle.includes("s");
  const isCorner = (hasW || hasE) && (hasN || hasS);

  // Compute raw target box before aspect/clamping
  let left = left0;
  let right = right0;
  let top = top0;
  let bottom = bottom0;

  if (mods.center) {
    let halfW = startW / 2;
    let halfH = startH / 2;

    if (hasW || hasE) {
      halfW = Math.max(0.5, Math.abs(pointer.x - cx));
    }
    if (hasN || hasS) {
      halfH = Math.max(0.5, Math.abs(pointer.y - cy));
    }

    if (mods.shift) {
      if (isCorner) {
        const scale = Math.max(halfW / (startW / 2), halfH / (startH / 2));
        halfW = (startW / 2) * scale;
        halfH = (startH / 2) * scale;
      } else if (hasW || hasE) {
        halfH = halfW / aspect;
      } else {
        halfW = halfH * aspect;
      }
    }

    // Clamp symmetrically around center so center doesn't drift when hitting edges
    const maxHalfW = Math.min(cx, bounds.width - cx);
    const maxHalfH = Math.min(cy, bounds.height - cy);

    if (mods.shift) {
      const clampScale = Math.min(
        1,
        halfW > 0 ? maxHalfW / halfW : 1,
        halfH > 0 ? maxHalfH / halfH : 1
      );
      halfW = Math.max(0.5, halfW * clampScale);
      halfH = Math.max(0.5, halfH * clampScale);
    } else {
      halfW = clamp(halfW, 0.5, Math.max(0.5, maxHalfW));
      halfH = clamp(halfH, 0.5, Math.max(0.5, maxHalfH));
    }

    left = cx - halfW;
    right = cx + halfW;
    top = cy - halfH;
    bottom = cy + halfH;
  } else {
    // Anchor is the opposite edge/corner
    if (hasW) left = clamp(pointer.x, 0, right0 - 1);
    if (hasE) right = clamp(pointer.x, left0 + 1, bounds.width);
    if (hasN) top = clamp(pointer.y, 0, bottom0 - 1);
    if (hasS) bottom = clamp(pointer.y, top0 + 1, bounds.height);

    if (mods.shift) {
      if (isCorner) {
        const rawW = Math.max(1, right - left);
        const rawH = Math.max(1, bottom - top);
        const scale = Math.max(rawW / startW, rawH / startH);

        let newW = startW * scale;
        let newH = startH * scale;

        const maxAvailW = hasW ? right0 : bounds.width - left0;
        const maxAvailH = hasN ? bottom0 : bounds.height - top0;
        const fitScale = Math.min(1, maxAvailW / newW, maxAvailH / newH);
        newW = Math.max(1, newW * fitScale);
        newH = Math.max(1, newH * fitScale);

        if (hasW) left = right0 - newW;
        else right = left0 + newW;

        if (hasN) top = bottom0 - newH;
        else bottom = top0 + newH;
      } else if (hasW || hasE) {
        let newW = Math.max(1, right - left);
        let newH = newW / aspect;
        const maxAvailW = hasW ? right0 : bounds.width - left0;
        const maxHalfH = Math.min(cy, bounds.height - cy);
        const fitScale = Math.min(1, maxAvailW / newW, (maxHalfH * 2) / newH);
        newW = Math.max(1, newW * fitScale);
        newH = Math.max(1, newH * fitScale);

        if (hasW) left = right0 - newW;
        else right = left0 + newW;
        top = cy - newH / 2;
        bottom = cy + newH / 2;
      } else {
        let newH = Math.max(1, bottom - top);
        let newW = newH * aspect;
        const maxAvailH = hasN ? bottom0 : bounds.height - top0;
        const maxHalfW = Math.min(cx, bounds.width - cx);
        const fitScale = Math.min(1, maxAvailH / newH, (maxHalfW * 2) / newW);
        newW = Math.max(1, newW * fitScale);
        newH = Math.max(1, newH * fitScale);

        if (hasN) top = bottom0 - newH;
        else bottom = top0 + newH;
        left = cx - newW / 2;
        right = cx + newW / 2;
      }
    }
  }

  return clampRectToBounds(
    {
      x: left,
      y: top,
      width: Math.max(1, right - left),
      height: Math.max(1, bottom - top),
    },
    bounds
  );
}

/**
 * Converts a pointer coordinate in stage/screen pixels into oriented image coordinates.
 */
export function screenToImagePoint(
  screenPoint: Point,
  stagePos: Point,
  zoom: number
): Point {
  return {
    x: (screenPoint.x - stagePos.x) / zoom,
    y: (screenPoint.y - stagePos.y) / zoom,
  };
}

/**
 * Sanitizes filename stem on the frontend for live preview (mirrors Rust `sanitize_filename`).
 */
export function previewSanitizedFilename(input: string): string {
  const normalized = input.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  let out = "";
  let lastUnderscore = false;

  for (const ch of normalized) {
    if (/[A-Za-z0-9-]/.test(ch)) {
      out += ch;
      lastUnderscore = false;
    } else if (/[\s_]/.test(ch)) {
      if (!lastUnderscore && out.length > 0) {
        out += "_";
        lastUnderscore = true;
      }
    }
  }

  const trimmed = out.replace(/^[_-]+|[_-]+$/g, "");
  return trimmed.length > 0 ? trimmed : "corte";
}
