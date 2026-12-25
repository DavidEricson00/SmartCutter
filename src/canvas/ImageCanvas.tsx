import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image as KonvaImage, Layer, Rect as KonvaRect, Stage } from "react-konva";
import type Konva from "konva";
import { convertFileSrc } from "@tauri-apps/api/core";
import { useEditorStore } from "../store/useEditorStore";
import {
  clamp,
  computeDrawnRect,
  getKonvaImagePlacement,
  getOrientedSize,
  HandleId,
  ModifierFlags,
  moveRect,
  Point,
  Rect,
  resizeRectByHandle,
  screenToImagePoint,
} from "../tools/rectangle/rectMath";

interface ImageCanvasProps {
  onOpenImageDialog: () => void;
}

type DragInteraction =
  | { type: "pan"; startScreen: Point; startStagePos: Point }
  | { type: "draw"; anchor: Point; lastImgPoint: Point }
  | { type: "move"; startRect: Rect; startImgPoint: Point }
  | { type: "resize"; handle: HandleId; startRect: Rect };

const MIN_ZOOM = 0.02;
const MAX_ZOOM = 32;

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

/**
 * Generates a small reusable checkerboard pattern canvas for transparency preview.
 */
function createCheckerboardPattern(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#2b2f36";
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = "#393f49";
    ctx.fillRect(0, 0, 8, 8);
    ctx.fillRect(8, 8, 8, 8);
  }
  return canvas;
}

export const ImageCanvas: React.FC<ImageCanvasProps> = ({ onOpenImageDialog }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);

  const image = useEditorStore((s) => s.image);
  const rotation = useEditorStore((s) => s.rotation);
  const zoom = useEditorStore((s) => s.zoom);
  const stagePos = useEditorStore((s) => s.stagePos);
  const fitTrigger = useEditorStore((s) => s.fitTrigger);
  const selection = useEditorStore((s) => s.selection);
  const centerModifierKey = useEditorStore((s) => s.centerModifierKey);

  const setZoomAndPos = useEditorStore((s) => s.setZoomAndPos);
  const setSelection = useEditorStore((s) => s.setSelection);
  const setCursorPos = useEditorStore((s) => s.setCursorPos);

  const [viewportSize, setViewportSize] = useState({ width: 800, height: 600 });
  const [htmlImage, setHtmlImage] = useState<HTMLImageElement | null>(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const [cursorStyle, setCursorStyle] = useState("crosshair");

  const interactionRef = useRef<DragInteraction | null>(null);
  const spacePressedRef = useRef(false);
  const liveStagePosRef = useRef<Point>(stagePos);
  const liveZoomRef = useRef<number>(zoom);

  useEffect(() => {
    liveStagePosRef.current = stagePos;
    liveZoomRef.current = zoom;
  }, [stagePos, zoom]);

  const checkerPattern = useMemo(() => createCheckerboardPattern(), []);

  // Measure container dynamically
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        setViewportSize({
          width: Math.max(100, Math.floor(width)),
          height: Math.max(100, Math.floor(height)),
        });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Load image via Tauri asset protocol (fast even for 8000x8000)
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

  const orientedSize = useMemo(() => {
    if (!image) return null;
    return getOrientedSize(image.width, image.height, rotation);
  }, [image, rotation]);

  const imagePlacement = useMemo(() => {
    if (!image) return { x: 0, y: 0, rotation: 0 as const };
    return getKonvaImagePlacement(image.width, image.height, rotation);
  }, [image, rotation]);

  // Fit to screen when requested or when a new image/rotation loads
  useEffect(() => {
    if (!orientedSize) return;
    const padding = 48;
    const availW = Math.max(64, viewportSize.width - padding * 2);
    const availH = Math.max(64, viewportSize.height - padding * 2);
    const fitZoom = clamp(
      Math.min(availW / orientedSize.width, availH / orientedSize.height, 1),
      MIN_ZOOM,
      MAX_ZOOM
    );
    const x = Math.round((viewportSize.width - orientedSize.width * fitZoom) / 2);
    const y = Math.round((viewportSize.height - orientedSize.height * fitZoom) / 2);
    setZoomAndPos(fitZoom, { x, y });
  }, [fitTrigger, orientedSize?.width, orientedSize?.height, setZoomAndPos]);

  const getModifiers = useCallback(
    (evt: MouseEvent | KeyboardEvent): ModifierFlags => ({
      shift: evt.shiftKey,
      center: centerModifierKey === "ctrl" ? evt.ctrlKey : evt.altKey,
    }),
    [centerModifierKey]
  );

  // Global keyboard listeners: Space (pan / reposition during draw), Arrow keys (nudge), Escape
  useEffect(() => {
    const isInputFocused = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isInputFocused(e.target)) return;

      if (e.code === "Space") {
        e.preventDefault();
        spacePressedRef.current = true;
        setSpacePressed(true);
        return;
      }

      if (e.key === "Escape") {
        setSelection(null);
        return;
      }

      if (
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "ArrowUp" ||
        e.key === "ArrowDown"
      ) {
        const state = useEditorStore.getState();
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
        state.setSelection(moveRect(state.selection, dx, dy, bounds));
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
  }, [setSelection]);

  // Wheel zoom centered at mouse pointer
  const handleWheel = useCallback(
    (e: Konva.KonvaEventObject<WheelEvent>) => {
      e.evt.preventDefault();
      if (!image) return;
      const stage = stageRef.current;
      if (!stage) return;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const oldZoom = liveZoomRef.current;
      const oldPos = liveStagePosRef.current;
      const scaleBy = 1.12;
      const direction = e.evt.deltaY > 0 ? -1 : 1;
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
        x: pointer.x - mousePointTo.x * newZoom,
        y: pointer.y - mousePointTo.y * newZoom,
      };

      liveZoomRef.current = newZoom;
      liveStagePosRef.current = newPos;
      setZoomAndPos(newZoom, newPos);
    },
    [image, setZoomAndPos]
  );

  const handleMouseDown = useCallback(
    (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (!orientedSize) return;
      const stage = stageRef.current;
      if (!stage) return;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      // Middle click or Space + left click -> pan canvas smoothly
      if (e.evt.button === 1 || (e.evt.button === 0 && spacePressedRef.current)) {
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

      const imgPt = screenToImagePoint(
        pointer,
        liveStagePosRef.current,
        liveZoomRef.current
      );

      // 1. Check resize handles first
      if (selection) {
        const handle = hitTestHandle(imgPt, selection, liveZoomRef.current);
        if (handle) {
          interactionRef.current = {
            type: "resize",
            handle,
            startRect: { ...selection },
          };
          setCursorStyle(HANDLE_CURSORS[handle]);
          return;
        }

        // 2. Check inside existing selection -> move selection
        if (isPointInsideRect(imgPt, selection)) {
          interactionRef.current = {
            type: "move",
            startRect: { ...selection },
            startImgPoint: imgPt,
          };
          setCursorStyle("move");
          return;
        }
      }

      // 3. Start drawing a new selection rectangle
      const clampedAnchor: Point = {
        x: clamp(imgPt.x, 0, orientedSize.width),
        y: clamp(imgPt.y, 0, orientedSize.height),
      };
      interactionRef.current = {
        type: "draw",
        anchor: clampedAnchor,
        lastImgPoint: clampedAnchor,
      };
      setSelection({
        x: Math.round(clampedAnchor.x),
        y: Math.round(clampedAnchor.y),
        width: 1,
        height: 1,
      });
    },
    [orientedSize, selection, setSelection]
  );

  const handleMouseMove = useCallback(
    (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (!orientedSize) return;
      const stage = stageRef.current;
      if (!stage) return;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const interaction = interactionRef.current;

      // Fast-path panning: move Konva Stage directly without React re-render per pixel!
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

      if (!interaction) {
        if (spacePressedRef.current) {
          setCursorStyle("grab");
        } else if (selection) {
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

      if (interaction.type === "draw") {
        // Holding Space while drawing repositions the anchor without releasing mouse!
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
        setSelection(nextRect);
        return;
      }

      if (interaction.type === "move") {
        const dx = imgPt.x - interaction.startImgPoint.x;
        const dy = imgPt.y - interaction.startImgPoint.y;
        setSelection(moveRect(interaction.startRect, dx, dy, orientedSize));
        return;
      }

      if (interaction.type === "resize") {
        setSelection(
          resizeRectByHandle(
            interaction.startRect,
            interaction.handle,
            imgPt,
            orientedSize,
            mods
          )
        );
      }
    },
    [getModifiers, orientedSize, selection, setCursorPos, setSelection]
  );

  const finishInteraction = useCallback(() => {
    const interaction = interactionRef.current;
    if (!interaction) return;
    interactionRef.current = null;

    if (interaction.type === "pan") {
      setZoomAndPos(liveZoomRef.current, { ...liveStagePosRef.current });
      setCursorStyle(spacePressedRef.current ? "grab" : "crosshair");
    }
  }, [setZoomAndPos]);

  useEffect(() => {
    window.addEventListener("mouseup", finishInteraction);
    return () => window.removeEventListener("mouseup", finishInteraction);
  }, [finishInteraction]);

  const effectiveCursor = spacePressed
    ? interactionRef.current?.type === "pan"
      ? "grabbing"
      : "grab"
    : cursorStyle;

  const handleSize = 8 / zoom;
  const strokeWidth = 1.5 / zoom;

  return (
    <div
      ref={containerRef}
      className="canvas-viewport"
      style={{ cursor: image ? effectiveCursor : "default" }}
    >
      {!image && (
        <div className="empty-state">
          <div className="empty-card">
            <h2>Smart Cutter</h2>
            <p>Arraste uma imagem aqui ou clique para abrir um arquivo.</p>
            <button className="btn btn-primary" onClick={onOpenImageDialog}>
              Abrir imagem
            </button>
            <span className="empty-hint">
              PNG, JPEG, WebP, BMP, TIFF ou GIF • O original nunca é alterado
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
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={finishInteraction}
          onMouseLeave={() => setCursorPos(null)}
        >
          {/* Dedicated non-listening image layer for 60fps selection dragging even on 8000x8000 images */}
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
            {htmlImage && (
              <KonvaImage
                image={htmlImage}
                x={imagePlacement.x}
                y={imagePlacement.y}
                rotation={imagePlacement.rotation}
                perfectDrawEnabled={false}
              />
            )}
          </Layer>

          {/* Lightweight selection overlay layer */}
          <Layer listening={false}>
            {selection && (
              <>
                {/* Dim outside the selection */}
                <KonvaRect
                  x={0}
                  y={0}
                  width={orientedSize.width}
                  height={selection.y}
                  fill="rgba(0, 0, 0, 0.5)"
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
                  fill="rgba(0, 0, 0, 0.5)"
                  perfectDrawEnabled={false}
                />
                <KonvaRect
                  x={0}
                  y={selection.y}
                  width={selection.x}
                  height={selection.height}
                  fill="rgba(0, 0, 0, 0.5)"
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
                  fill="rgba(0, 0, 0, 0.5)"
                  perfectDrawEnabled={false}
                />

                {/* Crisp selection border */}
                <KonvaRect
                  x={selection.x}
                  y={selection.y}
                  width={selection.width}
                  height={selection.height}
                  stroke="#38bdf8"
                  strokeWidth={strokeWidth}
                  perfectDrawEnabled={false}
                />
                <KonvaRect
                  x={selection.x}
                  y={selection.y}
                  width={selection.width}
                  height={selection.height}
                  stroke="#ffffff"
                  strokeWidth={strokeWidth}
                  dash={[6 / zoom, 6 / zoom]}
                  perfectDrawEnabled={false}
                />

                {/* 8 resize handles */}
                {HANDLE_IDS.map((id) => {
                  const pt = getHandleCenter(selection, id);
                  return (
                    <KonvaRect
                      key={id}
                      x={pt.x - handleSize / 2}
                      y={pt.y - handleSize / 2}
                      width={handleSize}
                      height={handleSize}
                      fill="#ffffff"
                      stroke="#0284c7"
                      strokeWidth={1.5 / zoom}
                      perfectDrawEnabled={false}
                    />
                  );
                })}
              </>
            )}
          </Layer>
        </Stage>
      )}
    </div>
  );
};
