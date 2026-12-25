import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Group,
  Image as KonvaImage,
  Layer,
  Line,
  Rect as KonvaRect,
  Stage,
  Text as KonvaText,
} from "react-konva";
import type Konva from "konva";
import { convertFileSrc } from "@tauri-apps/api/core";
import { doesRectFitSize, useEditorStore } from "../store/useEditorStore";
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
  moveRect,
  Point,
  Rect,
  resizeRectByHandle,
  screenToImagePoint,
} from "../tools/rectangle/rectMath";
import { computeSpriteGridPreview } from "../tools/sprite/spriteMath";

interface ImageCanvasProps {
  onOpenImageDialog: () => void;
}

type DragInteraction =
  | { type: "pan"; startScreen: Point; startStagePos: Point }
  | { type: "draw"; anchor: Point; lastImgPoint: Point }
  | { type: "move"; startRect: Rect; startImgPoint: Point }
  | { type: "resize"; handle: HandleId; startRect: Rect };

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

export const ImageCanvas: React.FC<ImageCanvasProps> = ({ onOpenImageDialog }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);

  const image = useEditorStore((s) => s.image);
  const activeTool = useEditorStore((s) => s.activeTool);
  const rotation = useEditorStore((s) => s.rotation);
  const flipH = useEditorStore((s) => s.flipH);
  const flipV = useEditorStore((s) => s.flipV);
  const zoom = useEditorStore((s) => s.zoom);
  const stagePos = useEditorStore((s) => s.stagePos);
  const viewportSize = useEditorStore((s) => s.viewportSize);
  const areas = useEditorStore((s) => s.areas);
  const activeAreaIndex = useEditorStore((s) => s.activeAreaIndex);
  const selection = useEditorStore((s) => s.selection);
  const sprite = useEditorStore((s) => s.sprite);
  const trimPreviewBounds = useEditorStore((s) => s.trimPreviewBounds);

  const setViewportSize = useEditorStore((s) => s.setViewportSize);
  const setZoomAndPos = useEditorStore((s) => s.setZoomAndPos);
  const setSelection = useEditorStore((s) => s.setSelection);
  const selectCropArea = useEditorStore((s) => s.selectCropArea);
  const removeActiveCropArea = useEditorStore((s) => s.removeActiveCropArea);
  const setCursorPos = useEditorStore((s) => s.setCursorPos);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);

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

  // Measure container dynamically and keep store viewportSize in sync
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const syncSize = (width: number, height: number) => {
      const next = {
        width: Math.max(100, Math.floor(width)),
        height: Math.max(100, Math.floor(height)),
      };
      setViewportSize(next);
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

  // Native non-passive wheel listener for reliable zoom centered on mouse cursor
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (evt: WheelEvent) => {
      const state = useEditorStore.getState();
      if (!state.image) return;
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

  // Global keyboard listeners: Space, Tool shortcuts (M/H), Arrow keys (nudge), Escape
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
      if (isInputFocused(e.target)) return;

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

      if (e.key === "Escape") {
        setSelection(null);
        return;
      }

      if (e.key === "Delete" && useEditorStore.getState().areas.length > 0) {
        e.preventDefault();
        removeActiveCropArea();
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
  }, [setActiveTool, setSelection]);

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

      // Only draw/move/resize selection when rectangle tool is active
      if (activeTool !== "rectangle") return;

      const imgPt = screenToImagePoint(
        pointer,
        liveStagePosRef.current,
        liveZoomRef.current
      );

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

      // Check inactive numbered areas (click to select & move)
      if (areas.length > 1) {
        for (let i = areas.length - 1; i >= 0; i--) {
          if (i === activeAreaIndex) continue;
          if (isPointInsideRect(imgPt, areas[i])) {
            selectCropArea(i);
            interactionRef.current = {
              type: "move",
              startRect: { ...areas[i] },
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
    [activeAreaIndex, activeTool, areas, orientedSize, selectCropArea, selection, setSelection]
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

      if (!interaction) {
        if (spacePressedRef.current || activeTool === "hand") {
          setCursorStyle("grab");
        } else if (activeTool !== "rectangle") {
          setCursorStyle("default");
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
    [activeTool, getModifiers, orientedSize, selection, setCursorPos, setSelection]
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
    }
  }, [activeTool, setZoomAndPos]);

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
            )}
          </Layer>

          {/* Lightweight overlay layer (selection, sprite grid, or trim bounds) */}
          <Layer listening={false}>
            {(activeTool === "rectangle" || activeTool === "hand") && selection && (
              <>
                {areas.length <= 1 && (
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

                {/* Inactive numbered areas when multiple areas exist */}
                {areas.length > 1 &&
                  areas.map((area, idx) => {
                    if (idx === activeAreaIndex) return null;
                    const badgeSize = 18 / zoom;
                    return (
                      <Group key={`inactive-area-${idx}`}>
                        <KonvaRect
                          x={area.x}
                          y={area.y}
                          width={area.width}
                          height={area.height}
                          fill="rgba(20, 115, 230, 0.1)"
                          stroke="#94a3b8"
                          strokeWidth={1.2 / zoom}
                          dash={[5 / zoom, 5 / zoom]}
                          perfectDrawEnabled={false}
                        />
                        <KonvaRect
                          x={area.x}
                          y={area.y}
                          width={badgeSize}
                          height={badgeSize}
                          fill="#383838"
                          perfectDrawEnabled={false}
                        />
                        <KonvaText
                          x={area.x}
                          y={area.y + 3 / zoom}
                          width={badgeSize}
                          align="center"
                          text={String(idx + 1)}
                          fontSize={11 / zoom}
                          fill="#e8e8e8"
                          perfectDrawEnabled={false}
                        />
                      </Group>
                    );
                  })}

                <KonvaRect
                  x={selection.x}
                  y={selection.y}
                  width={selection.width}
                  height={selection.height}
                  stroke={
                    doesRectFitSize(selection, orientedSize)
                      ? "#1473e6"
                      : "#f59e0b"
                  }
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

                {areas.length > 1 && (
                  <Group>
                    <KonvaRect
                      x={selection.x}
                      y={selection.y}
                      width={18 / zoom}
                      height={18 / zoom}
                      fill="#1473e6"
                      perfectDrawEnabled={false}
                    />
                    <KonvaText
                      x={selection.x}
                      y={selection.y + 3 / zoom}
                      width={18 / zoom}
                      align="center"
                      text={String(activeAreaIndex + 1)}
                      fontSize={11 / zoom}
                      fontStyle="bold"
                      fill="#ffffff"
                      perfectDrawEnabled={false}
                    />
                  </Group>
                )}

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
                      stroke="#1473e6"
                      strokeWidth={1.5 / zoom}
                      perfectDrawEnabled={false}
                    />
                  );
                })}
              </>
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
                    {/* Fast line fallback for very dense grids */}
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
