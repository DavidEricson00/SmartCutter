import {
  clamp,
  clampRectToBounds,
  flipRectHorizontal,
  flipRectVertical,
  Point,
  Rect,
  rotateRect90CCW,
  rotateRect90CW,
  scaleRectToSize,
  Size,
} from "../rectangle/rectMath";

export type SelectionCombineOp = "replace" | "add" | "subtract";

export type SelectionShape =
  | { kind: "rect"; x: number; y: number; width: number; height: number }
  | { kind: "ellipse"; x: number; y: number; width: number; height: number }
  | { kind: "polygon"; points: Point[] }
  | {
      kind: "wand";
      seedX: number;
      seedY: number;
      tolerance: number;
      contiguous: boolean;
    };

export interface SelectionOp {
  op: SelectionCombineOp;
  shape: SelectionShape;
}

export interface SelectionArea {
  x: number;
  y: number;
  width: number;
  height: number;
  ops: SelectionOp[];
  inverted: boolean;
  expand: number;
  feather: number;
}

export type PixelEditMode = "erase" | "keepOnly";

export interface PixelEditOp {
  mode: PixelEditMode;
  ops: SelectionOp[];
  inverted: boolean;
  expand: number;
  feather: number;
}

export function makeRectArea(rect: Rect, feather = 0): SelectionArea {
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    ops: [{ op: "replace", shape: { kind: "rect", ...rect } }],
    inverted: false,
    expand: 0,
    feather,
  };
}

export function makeEllipseArea(rect: Rect, feather = 0): SelectionArea {
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    ops: [{ op: "replace", shape: { kind: "ellipse", ...rect } }],
    inverted: false,
    expand: 0,
    feather,
  };
}

export function computePolygonBounds(points: Point[], bounds: Size): Rect | null {
  if (points.length < 3) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return clampRectToBounds(
    {
      x: Math.floor(minX),
      y: Math.floor(minY),
      width: Math.max(1, Math.ceil(maxX) - Math.floor(minX)),
      height: Math.max(1, Math.ceil(maxY) - Math.floor(minY)),
    },
    bounds
  );
}

export function simplifyFreehandPoints(points: Point[], minDist = 2.5): Point[] {
  if (points.length <= 3) return points;
  const minDist2 = minDist * minDist;
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = out[out.length - 1];
    const dx = points[i].x - prev.x;
    const dy = points[i].y - prev.y;
    if (dx * dx + dy * dy >= minDist2) {
      out.push(points[i]);
    }
  }
  return out;
}

export function normalizeSelectionArea(
  raw: Partial<SelectionArea> & Rect
): SelectionArea {
  const ops =
    Array.isArray(raw.ops) && raw.ops.length > 0
      ? raw.ops
      : [
          {
            op: "replace" as const,
            shape: {
              kind: "rect" as const,
              x: raw.x,
              y: raw.y,
              width: raw.width,
              height: raw.height,
            },
          },
        ];
  return {
    x: raw.x,
    y: raw.y,
    width: raw.width,
    height: raw.height,
    ops,
    inverted: Boolean(raw.inverted),
    expand: typeof raw.expand === "number" ? Math.round(raw.expand) : 0,
    feather: typeof raw.feather === "number" && raw.feather > 0 ? raw.feather : 0,
  };
}

export function unionRects(a: Rect, b: Rect): Rect {
  const x1 = Math.min(a.x, b.x);
  const y1 = Math.min(a.y, b.y);
  const x2 = Math.max(a.x + a.width, b.x + b.width);
  const y2 = Math.max(a.y + a.height, b.y + b.height);
  return { x: x1, y: y1, width: Math.max(1, x2 - x1), height: Math.max(1, y2 - y1) };
}

export function combineSelectionArea(
  existing: SelectionArea | null,
  op: SelectionCombineOp,
  shape: SelectionShape,
  shapeBounds: Rect,
  imgBounds: Size,
  feather = 0
): SelectionArea {
  if (!existing || op === "replace") {
    return {
      ...clampRectToBounds(shapeBounds, imgBounds),
      ops: [{ op: "replace", shape }],
      inverted: false,
      expand: 0,
      feather,
    };
  }

  const nextBounds =
    op === "add"
      ? clampRectToBounds(unionRects(existing, shapeBounds), imgBounds)
      : {
          x: existing.x,
          y: existing.y,
          width: existing.width,
          height: existing.height,
        };

  return {
    ...nextBounds,
    ops: [...existing.ops, { op, shape }],
    inverted: existing.inverted,
    expand: existing.expand,
    feather: existing.feather,
  };
}

function translateShape(shape: SelectionShape, dx: number, dy: number, bounds: Size): SelectionShape {
  switch (shape.kind) {
    case "rect":
      return {
        kind: "rect",
        x: clamp(Math.round(shape.x + dx), 0, Math.max(0, bounds.width - shape.width)),
        y: clamp(Math.round(shape.y + dy), 0, Math.max(0, bounds.height - shape.height)),
        width: shape.width,
        height: shape.height,
      };
    case "ellipse":
      return {
        kind: "ellipse",
        x: clamp(Math.round(shape.x + dx), 0, Math.max(0, bounds.width - shape.width)),
        y: clamp(Math.round(shape.y + dy), 0, Math.max(0, bounds.height - shape.height)),
        width: shape.width,
        height: shape.height,
      };
    case "polygon":
      return {
        kind: "polygon",
        points: shape.points.map((p) => ({
          x: clamp(p.x + dx, 0, bounds.width),
          y: clamp(p.y + dy, 0, bounds.height),
        })),
      };
    case "wand":
      return {
        ...shape,
        seedX: clamp(Math.round(shape.seedX + dx), 0, Math.max(0, bounds.width - 1)),
        seedY: clamp(Math.round(shape.seedY + dy), 0, Math.max(0, bounds.height - 1)),
      };
  }
}

export function translateSelectionArea(
  start: SelectionArea,
  dx: number,
  dy: number,
  bounds: Size
): SelectionArea {
  const clampedX = clamp(
    Math.round(start.x + dx),
    0,
    Math.max(0, bounds.width - start.width)
  );
  const clampedY = clamp(
    Math.round(start.y + dy),
    0,
    Math.max(0, bounds.height - start.height)
  );
  const actualDx = clampedX - start.x;
  const actualDy = clampedY - start.y;

  return {
    ...start,
    x: clampedX,
    y: clampedY,
    ops: start.ops.map((item) => ({
      ...item,
      shape: translateShape(item.shape, actualDx, actualDy, bounds),
    })),
  };
}

export function resizeSelectionArea(
  start: SelectionArea,
  nextRect: Rect,
  bounds: Size
): SelectionArea {
  if (
    start.ops.length === 1 &&
    (start.ops[0].shape.kind === "rect" || start.ops[0].shape.kind === "ellipse")
  ) {
    const kind = start.ops[0].shape.kind;
    return {
      ...start,
      ...nextRect,
      ops: [{ op: "replace", shape: { kind, ...nextRect } }],
    };
  }

  const sx = start.width > 0 ? nextRect.width / start.width : 1;
  const sy = start.height > 0 ? nextRect.height / start.height : 1;

  const mapX = (px: number) => nextRect.x + (px - start.x) * sx;
  const mapY = (py: number) => nextRect.y + (py - start.y) * sy;

  const scaledOps: SelectionOp[] = start.ops.map((item) => {
    const sh = item.shape;
    switch (sh.kind) {
      case "rect":
      case "ellipse": {
        const mapped = clampRectToBounds(
          {
            x: mapX(sh.x),
            y: mapY(sh.y),
            width: Math.max(1, sh.width * sx),
            height: Math.max(1, sh.height * sy),
          },
          bounds
        );
        return { ...item, shape: { kind: sh.kind, ...mapped } };
      }
      case "polygon":
        return {
          ...item,
          shape: {
            kind: "polygon",
            points: sh.points.map((p) => ({
              x: clamp(mapX(p.x), 0, bounds.width),
              y: clamp(mapY(p.y), 0, bounds.height),
            })),
          },
        };
      case "wand":
        return {
          ...item,
          shape: {
            ...sh,
            seedX: clamp(Math.round(mapX(sh.seedX)), 0, Math.max(0, bounds.width - 1)),
            seedY: clamp(Math.round(mapY(sh.seedY)), 0, Math.max(0, bounds.height - 1)),
          },
        };
    }
  });

  return {
    ...start,
    ...nextRect,
    ops: scaledOps,
  };
}

export function scaleSelectionAreaToSize(
  area: SelectionArea,
  sourceSize: Size,
  targetSize: Size
): SelectionArea {
  const sx = sourceSize.width > 0 ? targetSize.width / sourceSize.width : 1;
  const sy = sourceSize.height > 0 ? targetSize.height / sourceSize.height : 1;
  const nextRect = scaleRectToSize(area, sourceSize, targetSize);

  const scaledOps: SelectionOp[] = area.ops.map((item) => {
    const sh = item.shape;
    switch (sh.kind) {
      case "rect":
      case "ellipse":
        return {
          ...item,
          shape: {
            kind: sh.kind,
            ...scaleRectToSize(sh, sourceSize, targetSize),
          },
        };
      case "polygon":
        return {
          ...item,
          shape: {
            kind: "polygon",
            points: sh.points.map((p) => ({
              x: clamp(p.x * sx, 0, targetSize.width),
              y: clamp(p.y * sy, 0, targetSize.height),
            })),
          },
        };
      case "wand":
        return {
          ...item,
          shape: {
            ...sh,
            seedX: clamp(Math.round(sh.seedX * sx), 0, Math.max(0, targetSize.width - 1)),
            seedY: clamp(Math.round(sh.seedY * sy), 0, Math.max(0, targetSize.height - 1)),
          },
        };
    }
  });

  return {
    ...area,
    ...nextRect,
    ops: scaledOps,
  };
}

function transformShape90CW(shape: SelectionShape, viewW: number, viewH: number): SelectionShape {
  switch (shape.kind) {
    case "rect":
      return { kind: "rect", ...rotateRect90CW(shape, viewW, viewH) };
    case "ellipse":
      return { kind: "ellipse", ...rotateRect90CW(shape, viewW, viewH) };
    case "polygon":
      return {
        kind: "polygon",
        points: shape.points.map((p) => ({ x: viewH - p.y, y: p.x })),
      };
    case "wand":
      return {
        ...shape,
        seedX: Math.max(0, viewH - 1 - shape.seedY),
        seedY: shape.seedX,
      };
  }
}

function transformShape90CCW(shape: SelectionShape, viewW: number, viewH: number): SelectionShape {
  switch (shape.kind) {
    case "rect":
      return { kind: "rect", ...rotateRect90CCW(shape, viewW, viewH) };
    case "ellipse":
      return { kind: "ellipse", ...rotateRect90CCW(shape, viewW, viewH) };
    case "polygon":
      return {
        kind: "polygon",
        points: shape.points.map((p) => ({ x: p.y, y: viewW - p.x })),
      };
    case "wand":
      return {
        ...shape,
        seedX: shape.seedY,
        seedY: Math.max(0, viewW - 1 - shape.seedX),
      };
  }
}

function transformShapeFlipH(shape: SelectionShape, viewW: number): SelectionShape {
  switch (shape.kind) {
    case "rect":
      return { kind: "rect", ...flipRectHorizontal(shape, viewW) };
    case "ellipse":
      return { kind: "ellipse", ...flipRectHorizontal(shape, viewW) };
    case "polygon":
      return {
        kind: "polygon",
        points: shape.points.map((p) => ({ x: viewW - p.x, y: p.y })),
      };
    case "wand":
      return {
        ...shape,
        seedX: Math.max(0, viewW - 1 - shape.seedX),
      };
  }
}

function transformShapeFlipV(shape: SelectionShape, viewH: number): SelectionShape {
  switch (shape.kind) {
    case "rect":
      return { kind: "rect", ...flipRectVertical(shape, viewH) };
    case "ellipse":
      return { kind: "ellipse", ...flipRectVertical(shape, viewH) };
    case "polygon":
      return {
        kind: "polygon",
        points: shape.points.map((p) => ({ x: p.x, y: viewH - p.y })),
      };
    case "wand":
      return {
        ...shape,
        seedY: Math.max(0, viewH - 1 - shape.seedY),
      };
  }
}

export function rotateSelectionArea90CW(
  area: SelectionArea,
  viewW: number,
  viewH: number
): SelectionArea {
  return {
    ...area,
    ...rotateRect90CW(area, viewW, viewH),
    ops: area.ops.map((item) => ({
      ...item,
      shape: transformShape90CW(item.shape, viewW, viewH),
    })),
  };
}

export function rotateSelectionArea90CCW(
  area: SelectionArea,
  viewW: number,
  viewH: number
): SelectionArea {
  return {
    ...area,
    ...rotateRect90CCW(area, viewW, viewH),
    ops: area.ops.map((item) => ({
      ...item,
      shape: transformShape90CCW(item.shape, viewW, viewH),
    })),
  };
}

export function flipSelectionAreaH(area: SelectionArea, viewW: number): SelectionArea {
  return {
    ...area,
    ...flipRectHorizontal(area, viewW),
    ops: area.ops.map((item) => ({
      ...item,
      shape: transformShapeFlipH(item.shape, viewW),
    })),
  };
}

export function flipSelectionAreaV(area: SelectionArea, viewH: number): SelectionArea {
  return {
    ...area,
    ...flipRectVertical(area, viewH),
    ops: area.ops.map((item) => ({
      ...item,
      shape: transformShapeFlipV(item.shape, viewH),
    })),
  };
}

export function transformPixelEdits90CW(
  edits: PixelEditOp[],
  viewW: number,
  viewH: number
): PixelEditOp[] {
  return edits.map((e) => ({
    ...e,
    ops: e.ops.map((item) => ({
      ...item,
      shape: transformShape90CW(item.shape, viewW, viewH),
    })),
  }));
}

export function transformPixelEdits90CCW(
  edits: PixelEditOp[],
  viewW: number,
  viewH: number
): PixelEditOp[] {
  return edits.map((e) => ({
    ...e,
    ops: e.ops.map((item) => ({
      ...item,
      shape: transformShape90CCW(item.shape, viewW, viewH),
    })),
  }));
}

export function transformPixelEditsFlipH(
  edits: PixelEditOp[],
  viewW: number
): PixelEditOp[] {
  return edits.map((e) => ({
    ...e,
    ops: e.ops.map((item) => ({
      ...item,
      shape: transformShapeFlipH(item.shape, viewW),
    })),
  }));
}

export function transformPixelEditsFlipV(
  edits: PixelEditOp[],
  viewH: number
): PixelEditOp[] {
  return edits.map((e) => ({
    ...e,
    ops: e.ops.map((item) => ({
      ...item,
      shape: transformShapeFlipV(item.shape, viewH),
    })),
  }));
}
