import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Ellipse as KonvaEllipse,
  Group,
  Image as KonvaImage,
  Layer,
  Line,
  Rect as KonvaRect,
  Stage,
  Text as KonvaText,
} from "react-konva";
import type Konva from "konva";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import {
  doesRectFitSize,
  isAnyModalOpen,
  useEditorStore,
} from "../store/useEditorStore";
import {
  clamp,
  computeDrawnRect,
  getKonvaFlipGroupProps,
  getKonvaImagePlacement,
  getOrientedSize,
  HandleId,
  isCenterModifierActive,
  MAX_ZOOM,
  MIN_ZOOM,
  ModifierFlags,
  Point,
  Rect,
  resizeRectByHandle,
  screenToImagePoint,
} from "../tools/rectangle/rectMath";
import {
  combineSelectionArea,
  computePolygonBounds,
  resizeSelectionArea,
  SelectionArea,
  SelectionCombineOp,
  SelectionOp,
  simplifyFreehandPoints,
  translateSelectionArea,
} from "../tools/selection/selectionModel";
import { computeSpriteGridPreview } from "../tools/sprite/spriteMath";

interface ImageCanvasProps {
  onOpenImageDialog: () => void;
}

interface RustMaskPreview {
  x: number;
  y: number;
  width: number;
  height: number;
  maskPngBase64: string;
}

interface RustImagePreview {
  width: number;
  height: number;
  pngBase64: string;
}

interface DecodedMaskOverlay {
  x: number;
  y: number;
  width: number;
  height: number;
  img: HTMLImageElement;
}

type DragInteraction =
  | { type: "pan"; startScreen: Point; startStagePos: Point }
  | {
      type: "draw-shape";
      shapeKind: "rect" | "ellipse";
      combineOp: SelectionCombineOp;
      baseArea: SelectionArea | null;
      anchor: Point;
      lastImgPoint: Point;
    }
  | {
      type: "draw-freehand";
      combineOp: SelectionCombineOp;
      baseArea: SelectionArea | null;
      points: Point[];
    }
  | { type: "move"; startArea: SelectionArea; startImgPoint: Point }
  | { type: "resize"; handle: HandleId; startArea: SelectionArea };

const HANDLE_CURSORS: Record<HandleId, string> = {
  nw: "nwse-resize",
  n: "ns-resize",
  ne: "nesw-resize",
  e: "ew-resize",
  se: "nwse-resize",
  s: "ns-resize",
  sw: "nesw-resize",
  w: "ew-resize",
};

const HANDLE_IDS: HandleId[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

function getHandleCenter(rect: Rect, handle: HandleId): Point {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  switch (handle) {
    case "nw":
      return { x: rect.x, y: rect.y };
    case "n":
      return { x: cx, y: rect.y };
    case "ne":
      return { x: rect.x + rect.width, y: rect.y };
    case "e":
      return { x: rect.x + rect.width, y: cy };
    case "se":
      return { x: rect.x + rect.width, y: rect.y + rect.height };
    case "s":
      return { x: cx, y: rect.y + rect.height };
    case "sw":
      return { x: rect.x, y: rect.y + rect.height };
    case "w":
      return { x: rect.x, y: cy };
  }
}

function hitTestHandle(imgPt: Point, rect: Rect, zoom: number): HandleId | null {
  const hitRadius = 9 / zoom;
  for (const id of HANDLE_IDS) {
    const center = getHandleCenter(rect, id);
    if (
      Math.abs(imgPt.x - center.x) <= hitRadius &&
      Math.abs(imgPt.y - center.y) <= hitRadius
    ) {
      return id;
    }
  }
  return null;
}

function isPointInsideRect(pt: Point, rect: Rect): boolean {
  return (
    pt.x >= rect.x &&
    pt.x <= rect.x + rect.width &&
    pt.y >= rect.y &&
    pt.y <= rect.y + rect.height
  );
}

function areaNeedsRustMaskOverlay(area: SelectionArea): boolean {
  if (area.inverted || area.expand !== 0 || area.feather > 0) return true;
  if (area.ops.length > 1) return true;
  return area.ops.some((o) => o.shape.kind === "wand");
}

function createCheckerboardPattern(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#242424";
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = "#313131";
    ctx.fillRect(0, 0, 8, 8);
    ctx.fillRect(8, 8, 8, 8);
  }
  return canvas;
}

function decodeBase64Png(b64: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = `data:image/png;base64,${b64}`;
  });
}

function renderSimpleVectorOp(
  item: SelectionOp,
  idx: number,
  strokeColor: string,
  strokeWidth: number,
  zoom: number
) {
  const dash = [6 / zoom, 6 / zoom];
  const color = item.op === "subtract" ? "#f59e0b" : strokeColor;
  const shape = item.shape;

  if (shape.kind === "rect") {
    return (
      <Group key={`op-${idx}`}>
        <KonvaRect
          x={shape.x}
          y={shape.y}
          width={shape.width}
          height={shape.height}
          stroke={color}
          strokeWidth={strokeWidth}
          perfectDrawEnabled={false}
        />
        <KonvaRect
          x={shape.x}
          y={shape.y}
          width={shape.width}
          height={shape.height}
          stroke="#ffffff"
          strokeWidth={strokeWidth}
          dash={dash}
          perfectDrawEnabled={false}
        />
      </Group>
    );
  }

  if (shape.kind === "ellipse") {
    return (
      <Group key={`op-${idx}`}>
        <KonvaEllipse
          x={shape.x + shape.width / 2}
          y={shape.y + shape.height / 2}
          radiusX={Math.max(0.5, shape.width / 2)}
          radiusY={Math.max(0.5, shape.height / 2)}
          stroke={color}
          strokeWidth={strokeWidth}
          perfectDrawEnabled={false}
        />
        <KonvaEllipse
          x={shape.x + shape.width / 2}
          y={shape.y + shape.height / 2}
          radiusX={Math.max(0.5, shape.width / 2)}
          radiusY={Math.max(0.5, shape.height / 2)}
          stroke="#ffffff"
          strokeWidth={strokeWidth}
          dash={dash}
          perfectDrawEnabled={false}
        />
      </Group>
    );
  }

  if (shape.kind === "polygon" && shape.points.length >= 2) {
    const flat = shape.points.flatMap((p) => [p.x, p.y]);
    return (
      <Group key={`op-${idx}`}>
        <Line
          points={flat}
          closed
          fill={
            item.op === "subtract"
              ? "rgba(245, 158, 11, 0.14)"
              : "rgba(20, 115, 230, 0.12)"
          }
          stroke={color}
          strokeWidth={strokeWidth}
          perfectDrawEnabled={false}
        />
        <Line
          points={flat}
          closed
          stroke="#ffffff"
          strokeWidth={strokeWidth}
          dash={dash}
          perfectDrawEnabled={false}
        />
      </Group>
    );
  }

  return null;
}

export const ImageCanvas: React.FC<ImageCanvasProps> = ({ onOpenImageDialog }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);

  const image = useEditorStore((s) => s.image);
  const activeTool = useEditorStore((s) => s.activeTool);
  const selectionMode = useEditorStore((s) => s.selectionMode);
  const lassoMode = useEditorStore((s) => s.lassoMode);
  const wand = useEditorStore((s) => s.wand);
  const selectionFeather = useEditorStore((s) => s.selectionFeather);
  const rotation = useEditorStore((s) => s.rotation);
  const flipH = useEditorStore((s) => s.flipH);
  const flipV = useEditorStore((s) => s.flipV);
  const zoom = useEditorStore((s) => s.zoom);
  const stagePos = useEditorStore((s) => s.stagePos);
  const viewportSize = useEditorStore((s) => s.viewportSize);
  const areas = useEditorStore((s) => s.areas);
  const activeAreaIndex = useEditorStore((s) => s.activeAreaIndex);
  const selection = useEditorStore((s) => s.selection);
  const pixelEdits = useEditorStore((s) => s.pixelEdits);
  const sprite = useEditorStore((s) => s.sprite);
  const trimPreviewBounds = useEditorStore((s) => s.trimPreviewBounds);

  const setViewportSize = useEditorStore((s) => s.setViewportSize);
  const setZoomAndPos = useEditorStore((s) => s.setZoomAndPos);
  const setSelection = useEditorStore((s) => s.setSelection);
  const commitHistorySnapshot = useEditorStore((s) => s.commitHistorySnapshot);
  const selectCropArea = useEditorStore((s) => s.selectCropArea);
  const eraseActiveSelection = useEditorStore((s) => s.eraseActiveSelection);
  const setCursorPos = useEditorStore((s) => s.setCursorPos);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const setWandLoading = useEditorStore((s) => s.setWandLoading);
  const setToast = useEditorStore((s) => s.setToast);

  const [htmlImage, setHtmlImage] = useState<HTMLImageElement | null>(null);
  const [editedImage, setEditedImage] = useState<HTMLImageElement | null>(null);
  const [areaOverlays, setAreaOverlays] = useState<Record<number, DecodedMaskOverlay>>({});
  const [imageLoading, setImageLoading] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const [cursorStyle, setCursorStyle] = useState("crosshair");

  const [draftLassoPoints, setDraftLassoPoints] = useState<Point[]>([]);
  const [draftCursorPt, setDraftCursorPt] = useState<Point | null>(null);
  const polyCombineOpRef = useRef<SelectionCombineOp>("replace");

  const interactionRef = useRef<DragInteraction | null>(null);
  const spacePressedRef = useRef(false);
  const liveStagePosRef = useRef<Point>(stagePos);
  const liveZoomRef = useRef<number>(zoom);

  useEffect(() => {
    liveStagePosRef.current = stagePos;
    liveZoomRef.current = zoom;
  }, [stagePos, zoom]);

  useEffect(() => {
    setDraftLassoPoints([]);
    setDraftCursorPt(null);
  }, [activeTool, image?.path, lassoMode]);

  const checkerPattern = useMemo(() => createCheckerboardPattern(), []);

  // Measure container dynamically
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const syncSize = (width: number, height: number) => {
      setViewportSize({
        width: Math.max(100, Math.floor(width)),
        height: Math.max(100, Math.floor(height)),
      });
    };
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      syncSize(rect.width, rect.height);
    }
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        syncSize(entry.contentRect.width, entry.contentRect.height);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [setViewportSize]);

  // Native non-passive wheel listener for zoom centered on mouse cursor
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (evt: WheelEvent) => {
      const state = useEditorStore.getState();
      if (!state.image || isAnyModalOpen(state)) return;
      evt.preventDefault();

      const rect = el.getBoundingClientRect();
      const pointer = {
        x: evt.clientX - rect.left,
        y: evt.clientY - rect.top,
      };

      const oldZoom = liveZoomRef.current;
      const oldPos = liveStagePosRef.current;
      const scaleBy = 1.12;
      const direction = evt.deltaY > 0 ? -1 : 1;
      const newZoom = clamp(
        direction > 0 ? oldZoom * scaleBy : oldZoom / scaleBy,
        MIN_ZOOM,
        MAX_ZOOM
      );

      const mousePointTo = {
        x: (pointer.x - oldPos.x) / oldZoom,
        y: (pointer.y - oldPos.y) / oldZoom,
      };
      const newPos = {
        x: Math.round(pointer.x - mousePointTo.x * newZoom),
        y: Math.round(pointer.y - mousePointTo.y * newZoom),
      };

      liveZoomRef.current = newZoom;
      liveStagePosRef.current = newPos;
      state.setZoomAndPos(newZoom, newPos);
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Load original image via Tauri asset protocol
  useEffect(() => {
    if (!image) {
      setHtmlImage(null);
      setImageLoading(false);
      return;
    }

    let cancelled = false;
    setImageLoading(true);
    const img = new window.Image();
    img.decoding = "async";
    img.onload = () => {
      if (!cancelled) {
        setHtmlImage(img);
        setImageLoading(false);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        setHtmlImage(null);
        setImageLoading(false);
      }
    };
    img.src = convertFileSrc(image.path);

    return () => {
      cancelled = true;
    };
  }, [image]);

  // Authoritative Rust-rendered image when pixelEdits (Erase / KeepOnly) exist
  useEffect(() => {
    if (!image || pixelEdits.length === 0) {
      setEditedImage(null);
      return;
    }

    let cancelled = false;
    invoke<RustImagePreview>("preview_edited_image", {
      sourcePath: image.path,
      rotation,
      flipH,
      flipV,
      pixelEdits,
    })
      .then((res) => decodeBase64Png(res.pngBase64))
      .then((decoded) => {
        if (!cancelled) setEditedImage(decoded);
      })
      .catch(() => {
        if (!cancelled) setEditedImage(null);
      });

    return () => {
      cancelled = true;
    };
  }, [flipH, flipV, image, pixelEdits, rotation]);

  // Authoritative Rust-rendered mask overlays for ALL areas needing rasterization
  // (wand, inverted with holes, add/subtract, expand/contract, feather) — per area!
  const areasSignature = useMemo(
    () =>
      JSON.stringify(
        areas.map((a, idx) => ({
          idx,
          active: idx === activeAreaIndex,
          needs: areaNeedsRustMaskOverlay(a),
          ops: a.ops,
          inverted: a.inverted,
          expand: a.expand,
          feather: a.feather,
        }))
      ),
    [activeAreaIndex, areas]
  );

  useEffect(() => {
    if (!image || areas.length === 0) {
      setAreaOverlays({});
      setWandLoading(false);
      return;
    }

    const targets = areas
      .map((area, idx) => ({ area, idx }))
      .filter(({ area }) => areaNeedsRustMaskOverlay(area));

    if (targets.length === 0) {
      setAreaOverlays({});
      setWandLoading(false);
      return;
    }

    let cancelled = false;
    setWandLoading(true);

    const timer = window.setTimeout(() => {
      Promise.all(
        targets.map(async ({ area, idx }) => {
          const preview = await invoke<RustMaskPreview | null>(
            "preview_selection_mask",
            {
              sourcePath: image.path,
              rotation,
              flipH,
              flipV,
              ops: area.ops,
              inverted: area.inverted,
              expand: area.expand,
              feather: area.feather,
              pixelEdits,
              active: idx === activeAreaIndex,
            }
          );
          if (!preview) return [idx, null] as const;
          const img = await decodeBase64Png(preview.maskPngBase64);
          return [
            idx,
            {
              x: preview.x,
              y: preview.y,
              width: preview.width,
              height: preview.height,
              img,
            },
          ] as const;
        })
      )
        .then((entries) => {
          if (cancelled) return;
          const nextMap: Record<number, DecodedMaskOverlay> = {};
          for (const [idx, overlay] of entries) {
            if (overlay) nextMap[idx] = overlay;
          }
          setAreaOverlays(nextMap);
          setWandLoading(false);
        })
        .catch(() => {
          if (!cancelled) {
            setWandLoading(false);
          }
        });
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    activeAreaIndex,
    areas,
    areasSignature,
    flipH,
    flipV,
    image,
    pixelEdits,
    rotation,
    setWandLoading,
  ]);

  const orientedSize = useMemo(() => {
    if (!image) return null;
    return getOrientedSize(image.width, image.height, rotation);
  }, [image, rotation]);

  const imagePlacement = useMemo(() => {
    if (!image) return { x: 0, y: 0, rotation: 0 as const };
    return getKonvaImagePlacement(image.width, image.height, rotation);
  }, [image, rotation]);

  const flipGroupProps = useMemo(() => {
    if (!orientedSize) return { x: 0, y: 0, scaleX: 1, scaleY: 1 };
    return getKonvaFlipGroupProps(
      orientedSize.width,
      orientedSize.height,
      flipH,
      flipV
    );
  }, [orientedSize, flipH, flipV]);

  const spritePreview = useMemo(() => {
    if (!orientedSize || activeTool !== "sprite") return null;
    return computeSpriteGridPreview(orientedSize.width, orientedSize.height, sprite);
  }, [activeTool, orientedSize, sprite]);

  const getModifiers = useCallback(
    (evt: MouseEvent | KeyboardEvent): ModifierFlags => ({
      shift: evt.shiftKey,
      center: isCenterModifierActive(evt),
    }),
    []
  );

  const commitPolygonalLasso = useCallback(() => {
    if (!orientedSize || draftLassoPoints.length < 3) {
      setDraftLassoPoints([]);
      setDraftCursorPt(null);
      return;
    }
    const bounds = computePolygonBounds(draftLassoPoints, orientedSize);
    if (bounds) {
      const state = useEditorStore.getState();
      const nextArea = combineSelectionArea(
        state.selection,
        polyCombineOpRef.current,
        { kind: "polygon", points: draftLassoPoints },
        bounds,
        orientedSize,
        state.selectionFeather
      );
      setSelection(nextArea, true);
    }
    setDraftLassoPoints([]);
    setDraftCursorPt(null);
  }, [draftLassoPoints, orientedSize, setSelection]);

  // Global keyboard listeners (guarded against open modals and focused inputs!)
  useEffect(() => {
    const isInputFocused = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const state = useEditorStore.getState();
      if (isAnyModalOpen(state) || isInputFocused(e.target)) return;

      if (e.code === "Space") {
        e.preventDefault();
        spacePressedRef.current = true;
        setSpacePressed(true);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === "m") {
          setActiveTool("rectangle");
          return;
        }
        if (lower === "e") {
          setActiveTool("ellipse");
          return;
        }
        if (lower === "l") {
          setActiveTool("lasso");
          return;
        }
        if (lower === "w") {
          setActiveTool("wand");
          return;
        }
        if (lower === "g") {
          setActiveTool("sprite");
          return;
        }
        if (lower === "t") {
          setActiveTool("trim");
          return;
        }
        if (lower === "h") {
          setActiveTool("hand");
          return;
        }
      }

      if (e.key === "Enter" && draftLassoPoints.length >= 3) {
        e.preventDefault();
        commitPolygonalLasso();
        return;
      }

      if (e.key === "Escape") {
        if (draftLassoPoints.length > 0) {
          setDraftLassoPoints([]);
          setDraftCursorPt(null);
          return;
        }
        if (state.selection) {
          setSelection(null, true);
        }
        return;
      }

      if (e.key === "Delete" && state.selection) {
        e.preventDefault();
        eraseActiveSelection();
        return;
      }

      if (
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "ArrowUp" ||
        e.key === "ArrowDown"
      ) {
        if (!state.selection || !state.image) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const bounds = getOrientedSize(
          state.image.width,
          state.image.height,
          state.rotation
        );
        const dx =
          e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy =
          e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        state.setSelection(
          translateSelectionArea(state.selection, dx, dy, bounds),
          true
        );
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        spacePressedRef.current = false;
        setSpacePressed(false);
      }
    };

    const onWindowBlur = () => {
      spacePressedRef.current = false;
      setSpacePressed(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, [
    commitPolygonalLasso,
    draftLassoPoints.length,
    eraseActiveSelection,
    setActiveTool,
    setSelection,
  ]);

  const runMagicWandAt = useCallback(
    async (imgPt: Point, combineOp: SelectionCombineOp) => {
      if (!image || !orientedSize) return;
      const seedX = clamp(Math.floor(imgPt.x), 0, orientedSize.width - 1);
      const seedY = clamp(Math.floor(imgPt.y), 0, orientedSize.height - 1);
      const state = useEditorStore.getState();

      const wandShape = {
        kind: "wand" as const,
        seedX,
        seedY,
        tolerance: wand.tolerance,
        contiguous: wand.contiguous,
      };

      // Build candidate combined ops to compute exact bounds in Rust
      const candidateOps: SelectionOp[] =
        !state.selection || combineOp === "replace"
          ? [{ op: "replace", shape: wandShape }]
          : [...state.selection.ops, { op: combineOp, shape: wandShape }];

      setWandLoading(true);
      try {
        const preview = await invoke<RustMaskPreview | null>(
          "preview_selection_mask",
          {
            sourcePath: image.path,
            rotation,
            flipH,
            flipV,
            ops: candidateOps,
            inverted:
              combineOp === "replace"
                ? false
                : state.selection?.inverted ?? false,
            expand:
              combineOp === "replace" ? 0 : state.selection?.expand ?? 0,
            feather:
              combineOp === "replace"
                ? state.selectionFeather
                : state.selection?.feather ?? state.selectionFeather,
            pixelEdits: state.pixelEdits,
            active: true,
          }
        );

        if (!preview) {
          setSelection(null, true);
          return;
        }

        const nextArea: SelectionArea = {
          x: preview.x,
          y: preview.y,
          width: preview.width,
          height: preview.height,
          ops: candidateOps,
          inverted:
            combineOp === "replace" ? false : state.selection?.inverted ?? false,
          expand: combineOp === "replace" ? 0 : state.selection?.expand ?? 0,
          feather:
            combineOp === "replace"
              ? state.selectionFeather
              : state.selection?.feather ?? state.selectionFeather,
        };
        setSelection(nextArea, true);
      } catch (err) {
        setToast({
          kind: "error",
          title: "Erro na varinha mágica",
          detail: String(err),
        });
      } finally {
        setWandLoading(false);
      }
    },
    [
      flipH,
      flipV,
      image,
      orientedSize,
      rotation,
      setSelection,
      setToast,
      setWandLoading,
      wand.contiguous,
      wand.tolerance,
    ]
  );

  const handleMouseDown = useCallback(
    (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (!orientedSize) return;
      const stage = stageRef.current;
      if (!stage) return;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const shouldPan =
        e.evt.button === 1 ||
        (e.evt.button === 0 && (spacePressedRef.current || activeTool === "hand"));

      if (shouldPan) {
        e.evt.preventDefault();
        interactionRef.current = {
          type: "pan",
          startScreen: { x: e.evt.clientX, y: e.evt.clientY },
          startStagePos: { ...liveStagePosRef.current },
        };
        setCursorStyle("grabbing");
        return;
      }

      if (e.evt.button !== 0) return;

      const isSelectionTool =
        activeTool === "rectangle" ||
        activeTool === "ellipse" ||
        activeTool === "lasso" ||
        activeTool === "wand";

      if (!isSelectionTool) return;

      const imgPt = screenToImagePoint(
        pointer,
        liveStagePosRef.current,
        liveZoomRef.current
      );

      // Effective combine mode: Shift forces Add, Alt forces Subtract, else toolbar selectionMode
      const combineOp: SelectionCombineOp =
        selection && e.evt.shiftKey
          ? "add"
          : selection && e.evt.altKey
            ? "subtract"
            : selection
              ? selectionMode
              : "replace";

      if (activeTool === "wand") {
        void runMagicWandAt(imgPt, combineOp);
        return;
      }

      if (activeTool === "lasso" && lassoMode === "polygon") {
        const clampedPt: Point = {
          x: clamp(imgPt.x, 0, orientedSize.width),
          y: clamp(imgPt.y, 0, orientedSize.height),
        };
        if (draftLassoPoints.length === 0) {
          polyCombineOpRef.current = combineOp;
          setDraftLassoPoints([clampedPt]);
          setDraftCursorPt(clampedPt);
          return;
        }
        const first = draftLassoPoints[0];
        const dist = Math.hypot(clampedPt.x - first.x, clampedPt.y - first.y);
        if (
          (e.evt.detail >= 2 || dist <= 10 / liveZoomRef.current) &&
          draftLassoPoints.length >= 3
        ) {
          commitPolygonalLasso();
        } else {
          setDraftLassoPoints((pts) => [...pts, clampedPt]);
        }
        return;
      }

      // Resize handles & move existing selection (only in "replace" mode)
      if (selection && combineOp === "replace") {
        const handle = hitTestHandle(imgPt, selection, liveZoomRef.current);
        if (handle && (activeTool === "rectangle" || activeTool === "ellipse")) {
          interactionRef.current = {
            type: "resize",
            handle,
            startArea: selection,
          };
          setCursorStyle(HANDLE_CURSORS[handle]);
          return;
        }

        if (activeTool !== "lasso" && isPointInsideRect(imgPt, selection)) {
          interactionRef.current = {
            type: "move",
            startArea: selection,
            startImgPoint: imgPt,
          };
          setCursorStyle("move");
          return;
        }
      }

      // Click inactive numbered area to select & move
      if (combineOp === "replace" && areas.length > 1) {
        for (let i = areas.length - 1; i >= 0; i--) {
          if (i === activeAreaIndex) continue;
          if (isPointInsideRect(imgPt, areas[i])) {
            selectCropArea(i);
            interactionRef.current = {
              type: "move",
              startArea: areas[i],
              startImgPoint: imgPt,
            };
            setCursorStyle("move");
            return;
          }
        }
      }

      const clampedAnchor: Point = {
        x: clamp(imgPt.x, 0, orientedSize.width),
        y: clamp(imgPt.y, 0, orientedSize.height),
      };

      if (activeTool === "lasso" && lassoMode === "freehand") {
        interactionRef.current = {
          type: "draw-freehand",
          combineOp,
          baseArea: selection,
          points: [clampedAnchor],
        };
        setDraftLassoPoints([clampedAnchor]);
        return;
      }

      const shapeKind = activeTool === "ellipse" ? "ellipse" : "rect";
      interactionRef.current = {
        type: "draw-shape",
        shapeKind,
        combineOp,
        baseArea: selection,
        anchor: clampedAnchor,
        lastImgPoint: clampedAnchor,
      };
      const initialRect: Rect = {
        x: Math.round(clampedAnchor.x),
        y: Math.round(clampedAnchor.y),
        width: 1,
        height: 1,
      };
      setSelection(
        combineSelectionArea(
          selection,
          combineOp,
          { kind: shapeKind, ...initialRect },
          initialRect,
          orientedSize,
          selectionFeather
        ),
        false
      );
    },
    [
      activeAreaIndex,
      activeTool,
      areas,
      commitPolygonalLasso,
      draftLassoPoints,
      lassoMode,
      orientedSize,
      runMagicWandAt,
      selectCropArea,
      selection,
      selectionFeather,
      selectionMode,
      setSelection,
    ]
  );

  const handleMouseMove = useCallback(
    (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (!orientedSize) return;
      const stage = stageRef.current;
      if (!stage) return;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const interaction = interactionRef.current;

      if (interaction?.type === "pan") {
        const dx = e.evt.clientX - interaction.startScreen.x;
        const dy = e.evt.clientY - interaction.startScreen.y;
        const nextPos = {
          x: interaction.startStagePos.x + dx,
          y: interaction.startStagePos.y + dy,
        };
        liveStagePosRef.current = nextPos;
        stage.position(nextPos);
        stage.batchDraw();
        return;
      }

      const imgPt = screenToImagePoint(
        pointer,
        liveStagePosRef.current,
        liveZoomRef.current
      );
      setCursorPos({
        x: clamp(Math.floor(imgPt.x), 0, orientedSize.width),
        y: clamp(Math.floor(imgPt.y), 0, orientedSize.height),
      });

      if (
        activeTool === "lasso" &&
        lassoMode === "polygon" &&
        draftLassoPoints.length > 0
      ) {
        setDraftCursorPt({
          x: clamp(imgPt.x, 0, orientedSize.width),
          y: clamp(imgPt.y, 0, orientedSize.height),
        });
      }

      if (!interaction) {
        if (spacePressedRef.current || activeTool === "hand") {
          setCursorStyle("grab");
        } else if (
          activeTool !== "rectangle" &&
          activeTool !== "ellipse" &&
          activeTool !== "lasso" &&
          activeTool !== "wand"
        ) {
          setCursorStyle("default");
        } else if (
          selection &&
          selectionMode === "replace" &&
          (activeTool === "rectangle" || activeTool === "ellipse")
        ) {
          const handle = hitTestHandle(imgPt, selection, liveZoomRef.current);
          if (handle) {
            setCursorStyle(HANDLE_CURSORS[handle]);
          } else if (isPointInsideRect(imgPt, selection)) {
            setCursorStyle("move");
          } else {
            setCursorStyle("crosshair");
          }
        } else {
          setCursorStyle("crosshair");
        }
        return;
      }

      const mods = getModifiers(e.evt);

      if (interaction.type === "draw-shape") {
        if (spacePressedRef.current) {
          const dx = imgPt.x - interaction.lastImgPoint.x;
          const dy = imgPt.y - interaction.lastImgPoint.y;
          interaction.anchor = {
            x: interaction.anchor.x + dx,
            y: interaction.anchor.y + dy,
          };
        }
        interaction.lastImgPoint = imgPt;
        const nextRect = computeDrawnRect(
          interaction.anchor,
          imgPt,
          orientedSize,
          mods
        );
        const nextArea = combineSelectionArea(
          interaction.baseArea,
          interaction.combineOp,
          { kind: interaction.shapeKind, ...nextRect },
          nextRect,
          orientedSize,
          selectionFeather
        );
        setSelection(nextArea, false);
        return;
      }

      if (interaction.type === "draw-freehand") {
        const clampedPt: Point = {
          x: clamp(imgPt.x, 0, orientedSize.width),
          y: clamp(imgPt.y, 0, orientedSize.height),
        };
        interaction.points.push(clampedPt);
        setDraftLassoPoints([...interaction.points]);
        return;
      }

      if (interaction.type === "move") {
        const dx = imgPt.x - interaction.startImgPoint.x;
        const dy = imgPt.y - interaction.startImgPoint.y;
        setSelection(
          translateSelectionArea(interaction.startArea, dx, dy, orientedSize),
          false
        );
        return;
      }

      if (interaction.type === "resize") {
        const nextRect = resizeRectByHandle(
          interaction.startArea,
          interaction.handle,
          imgPt,
          orientedSize,
          mods
        );
        setSelection(
          resizeSelectionArea(interaction.startArea, nextRect, orientedSize),
          false
        );
      }
    },
    [
      activeTool,
      draftLassoPoints.length,
      getModifiers,
      lassoMode,
      orientedSize,
      selection,
      selectionFeather,
      selectionMode,
      setCursorPos,
      setSelection,
    ]
  );

  const finishInteraction = useCallback(() => {
    const interaction = interactionRef.current;
    if (!interaction) return;
    interactionRef.current = null;

    if (interaction.type === "pan") {
      setZoomAndPos(liveZoomRef.current, { ...liveStagePosRef.current });
      setCursorStyle(
        spacePressedRef.current || activeTool === "hand" ? "grab" : "crosshair"
      );
      return;
    }

    if (interaction.type === "draw-freehand" && orientedSize) {
      const simplified = simplifyFreehandPoints(interaction.points, 2.5);
      const bounds = computePolygonBounds(simplified, orientedSize);
      if (bounds && simplified.length >= 3) {
        const nextArea = combineSelectionArea(
          interaction.baseArea,
          interaction.combineOp,
          { kind: "polygon", points: simplified },
          bounds,
          orientedSize,
          selectionFeather
        );
        setSelection(nextArea, true);
      }
      setDraftLassoPoints([]);
      return;
    }

    if (
      interaction.type === "draw-shape" ||
      interaction.type === "move" ||
      interaction.type === "resize"
    ) {
      commitHistorySnapshot();
    }
  }, [
    activeTool,
    commitHistorySnapshot,
    orientedSize,
    selectionFeather,
    setSelection,
    setZoomAndPos,
  ]);

  useEffect(() => {
    window.addEventListener("mouseup", finishInteraction);
    return () => window.removeEventListener("mouseup", finishInteraction);
  }, [finishInteraction]);

  const effectiveCursor =
    spacePressed || activeTool === "hand"
      ? interactionRef.current?.type === "pan"
        ? "grabbing"
        : "grab"
      : cursorStyle;

  const handleSize = 8 / zoom;
  const strokeWidth = 1.5 / zoom;

  const showSelectionOverlay =
    activeTool === "rectangle" ||
    activeTool === "ellipse" ||
    activeTool === "lasso" ||
    activeTool === "wand" ||
    activeTool === "hand";

  const isSimpleSingleRect =
    selection &&
    areas.length <= 1 &&
    !areaNeedsRustMaskOverlay(selection) &&
    selection.ops[0]?.shape.kind === "rect";

  return (
    <div
      ref={containerRef}
      className="canvas-viewport"
      style={{ cursor: image ? effectiveCursor : "default" }}
    >
      {!image && (
        <div className="empty-state">
          <div className="empty-content">
            <h2>Abrir uma imagem para começar</h2>
            <p>Arraste um arquivo para esta área ou escolha no computador.</p>
            <button
              type="button"
              className="btn-export-primary btn-empty-open"
              onClick={onOpenImageDialog}
            >
              Abrir imagem
            </button>
            <span className="empty-formats">
              PNG, JPEG, WebP, BMP, TIFF ou GIF. O arquivo original nunca é alterado.
            </span>
          </div>
        </div>
      )}

      {image && imageLoading && (
        <div className="loading-badge">Carregando imagem...</div>
      )}

      {image && orientedSize && (
        <Stage
          ref={stageRef}
          width={viewportSize.width}
          height={viewportSize.height}
          x={stagePos.x}
          y={stagePos.y}
          scaleX={zoom}
          scaleY={zoom}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={finishInteraction}
          onMouseLeave={() => setCursorPos(null)}
        >
          {/* Dedicated non-listening image layer */}
          <Layer listening={false}>
            <KonvaRect
              x={0}
              y={0}
              width={orientedSize.width}
              height={orientedSize.height}
              fillPatternImage={checkerPattern as unknown as HTMLImageElement}
              fillPatternScaleX={1 / zoom}
              fillPatternScaleY={1 / zoom}
              perfectDrawEnabled={false}
            />
            {editedImage ? (
              <KonvaImage
                image={editedImage}
                x={0}
                y={0}
                perfectDrawEnabled={false}
              />
            ) : (
              htmlImage && (
                <Group
                  x={flipGroupProps.x}
                  y={flipGroupProps.y}
                  scaleX={flipGroupProps.scaleX}
                  scaleY={flipGroupProps.scaleY}
                >
                  <KonvaImage
                    image={htmlImage}
                    x={imagePlacement.x}
                    y={imagePlacement.y}
                    rotation={imagePlacement.rotation}
                    perfectDrawEnabled={false}
                  />
                </Group>
              )
            )}
          </Layer>

          {/* Lightweight overlay layer */}
          <Layer listening={false}>
            {showSelectionOverlay && areas.length > 0 && (
              <>
                {isSimpleSingleRect && selection && (
                  <>
                    <KonvaRect
                      x={0}
                      y={0}
                      width={orientedSize.width}
                      height={selection.y}
                      fill="rgba(0, 0, 0, 0.55)"
                      perfectDrawEnabled={false}
                    />
                    <KonvaRect
                      x={0}
                      y={selection.y + selection.height}
                      width={orientedSize.width}
                      height={Math.max(
                        0,
                        orientedSize.height - (selection.y + selection.height)
                      )}
                      fill="rgba(0, 0, 0, 0.55)"
                      perfectDrawEnabled={false}
                    />
                    <KonvaRect
                      x={0}
                      y={selection.y}
                      width={selection.x}
                      height={selection.height}
                      fill="rgba(0, 0, 0, 0.55)"
                      perfectDrawEnabled={false}
                    />
                    <KonvaRect
                      x={selection.x + selection.width}
                      y={selection.y}
                      width={Math.max(
                        0,
                        orientedSize.width - (selection.x + selection.width)
                      )}
                      height={selection.height}
                      fill="rgba(0, 0, 0, 0.55)"
                      perfectDrawEnabled={false}
                    />
                  </>
                )}

                {/* Render every area (inactive first, active on top) */}
                {areas.map((area, idx) => {
                  const isActive = idx === activeAreaIndex;
                  const rustOverlay = areaOverlays[idx];
                  const usesRustOverlay = areaNeedsRustMaskOverlay(area);
                  const strokeColor = isActive
                    ? doesRectFitSize(area, orientedSize) || area.inverted
                      ? "#1473e6"
                      : "#f59e0b"
                    : "#94a3b8";

                  return (
                    <Group key={`area-${idx}`}>
                      {usesRustOverlay && rustOverlay ? (
                        <KonvaImage
                          image={rustOverlay.img}
                          x={rustOverlay.x}
                          y={rustOverlay.y}
                          width={rustOverlay.width}
                          height={rustOverlay.height}
                          perfectDrawEnabled={false}
                        />
                      ) : (
                        area.ops.map((opItem, opIdx) =>
                          renderSimpleVectorOp(
                            opItem,
                            opIdx,
                            strokeColor,
                            isActive ? strokeWidth : 1.2 / zoom,
                            zoom
                          )
                        )
                      )}

                      {areas.length > 1 && (
                        <Group>
                          <KonvaRect
                            x={area.x}
                            y={area.y}
                            width={18 / zoom}
                            height={18 / zoom}
                            fill={isActive ? "#1473e6" : "#383838"}
                            perfectDrawEnabled={false}
                          />
                          <KonvaText
                            x={area.x}
                            y={area.y + 3 / zoom}
                            width={18 / zoom}
                            align="center"
                            text={String(idx + 1)}
                            fontSize={11 / zoom}
                            fontStyle={isActive ? "bold" : "normal"}
                            fill={isActive ? "#ffffff" : "#e8e8e8"}
                            perfectDrawEnabled={false}
                          />
                        </Group>
                      )}
                    </Group>
                  );
                })}

                {selection &&
                  !selection.inverted &&
                  (activeTool === "rectangle" || activeTool === "ellipse") &&
                  HANDLE_IDS.map((id) => {
                    const pt = getHandleCenter(selection, id);
                    return (
                      <KonvaRect
                        key={id}
                        x={pt.x - handleSize / 2}
                        y={pt.y - handleSize / 2}
                        width={handleSize}
                        height={handleSize}
                        fill="#ffffff"
                        stroke="#1473e6"
                        strokeWidth={1.5 / zoom}
                        perfectDrawEnabled={false}
                      />
                    );
                  })}
              </>
            )}

            {/* In-progress lasso path */}
            {draftLassoPoints.length > 0 && (
              <Line
                points={[
                  ...draftLassoPoints.flatMap((p) => [p.x, p.y]),
                  ...(draftCursorPt ? [draftCursorPt.x, draftCursorPt.y] : []),
                ]}
                stroke="#38bdf8"
                strokeWidth={strokeWidth}
                dash={[5 / zoom, 4 / zoom]}
                perfectDrawEnabled={false}
              />
            )}

            {activeTool === "sprite" && spritePreview && !spritePreview.error && (
              <>
                {spritePreview.cells.length <= 2500 ? (
                  spritePreview.cells.map((cell) => (
                    <KonvaRect
                      key={cell.index}
                      x={cell.x}
                      y={cell.y}
                      width={cell.width}
                      height={cell.height}
                      stroke={spritePreview.isExact ? "#38bdf8" : "#f59e0b"}
                      strokeWidth={1 / zoom}
                      perfectDrawEnabled={false}
                    />
                  ))
                ) : (
                  <>
                    {Array.from({ length: spritePreview.columns + 1 }, (_, c) => {
                      const x =
                        sprite.margin +
                        sprite.offsetX +
                        c * (spritePreview.cellWidth + sprite.spacing);
                      return (
                        <Line
                          key={`v-${c}`}
                          points={[x, 0, x, orientedSize.height]}
                          stroke="#38bdf8"
                          strokeWidth={1 / zoom}
                          perfectDrawEnabled={false}
                        />
                      );
                    })}
                    {Array.from({ length: spritePreview.rows + 1 }, (_, r) => {
                      const y =
                        sprite.margin +
                        sprite.offsetY +
                        r * (spritePreview.cellHeight + sprite.spacing);
                      return (
                        <Line
                          key={`h-${r}`}
                          points={[0, y, orientedSize.width, y]}
                          stroke="#38bdf8"
                          strokeWidth={1 / zoom}
                          perfectDrawEnabled={false}
                        />
                      );
                    })}
                  </>
                )}
              </>
            )}

            {activeTool === "trim" && trimPreviewBounds && (
              <>
                <KonvaRect
                  x={0}
                  y={0}
                  width={orientedSize.width}
                  height={trimPreviewBounds.y}
                  fill="rgba(0, 0, 0, 0.55)"
                  perfectDrawEnabled={false}
                />
                <KonvaRect
                  x={0}
                  y={trimPreviewBounds.y + trimPreviewBounds.height}
                  width={orientedSize.width}
                  height={Math.max(
                    0,
                    orientedSize.height -
                      (trimPreviewBounds.y + trimPreviewBounds.height)
                  )}
                  fill="rgba(0, 0, 0, 0.55)"
                  perfectDrawEnabled={false}
                />
                <KonvaRect
                  x={0}
                  y={trimPreviewBounds.y}
                  width={trimPreviewBounds.x}
                  height={trimPreviewBounds.height}
                  fill="rgba(0, 0, 0, 0.55)"
                  perfectDrawEnabled={false}
                />
                <KonvaRect
                  x={trimPreviewBounds.x + trimPreviewBounds.width}
                  y={trimPreviewBounds.y}
                  width={Math.max(
                    0,
                    orientedSize.width -
                      (trimPreviewBounds.x + trimPreviewBounds.width)
                  )}
                  height={trimPreviewBounds.height}
                  fill="rgba(0, 0, 0, 0.55)"
                  perfectDrawEnabled={false}
                />
                <KonvaRect
                  x={trimPreviewBounds.x}
                  y={trimPreviewBounds.y}
                  width={trimPreviewBounds.width}
                  height={trimPreviewBounds.height}
                  stroke="#34d399"
                  strokeWidth={strokeWidth}
                  perfectDrawEnabled={false}
                />
                <KonvaRect
                  x={trimPreviewBounds.x}
                  y={trimPreviewBounds.y}
                  width={trimPreviewBounds.width}
                  height={trimPreviewBounds.height}
                  stroke="#ffffff"
                  strokeWidth={strokeWidth}
                  dash={[6 / zoom, 6 / zoom]}
                  perfectDrawEnabled={false}
                />
              </>
            )}
          </Layer>
        </Stage>
      )}
    </div>
  );
};
