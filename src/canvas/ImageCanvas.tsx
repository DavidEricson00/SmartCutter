import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Group,
  Image as KonvaImage,
  Layer,
  Line,
  Rect as KonvaRect,
  Shape,
  Stage,
  Text as KonvaText,
} from "react-konva";
import type Konva from "konva";
import { convertFileSrc } from "@tauri-apps/api/core";
import appIconUrl from "../../assets/icon.svg";
import { useT } from "../i18n";
import { resolveTheme, TransparencyBg } from "../store/preferences";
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
  moveRect,
  Point,
  Rect,
  resizeRectByHandle,
  screenToImagePoint,
} from "../tools/rectangle/rectMath";
import {
  computeSpriteGridPreview,
  isSpriteGridDenseAtZoom,
} from "../tools/sprite/spriteMath";
import { MipmapPyramid } from "./imageMipmap";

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

function createCheckerboardPattern(bg: TransparencyBg): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    if (bg === "black") {
      ctx.fillStyle = "#111111";
      ctx.fillRect(0, 0, 16, 16);
    } else if (bg === "white") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 16, 16);
    } else if (bg === "checker-light") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = "#d4d4d4";
      ctx.fillRect(0, 0, 8, 8);
      ctx.fillRect(8, 8, 8, 8);
    } else {
      ctx.fillStyle = "#242424";
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = "#313131";
      ctx.fillRect(0, 0, 8, 8);
      ctx.fillRect(8, 8, 8, 8);
    }
  }
  return canvas;
}

export const ImageCanvas: React.FC<ImageCanvasProps> = ({ onOpenImageDialog }) => {
  const t = useT();
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const layerRef = useRef<Konva.Layer>(null);

  const image = useEditorStore((s) => s.image);
  const transparencyBg = useEditorStore((s) => s.preferences.transparencyBg);
  const themePref = useEditorStore((s) => s.preferences.theme);
  const pixelArtMode = useEditorStore((s) => s.pixelArtMode);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : true
  );

  useEffect(() => {
    if (themePref !== "system" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [themePref]);

  const isLightTheme = resolveTheme(themePref, systemDark) === "light";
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
  const commitHistorySnapshot = useEditorStore((s) => s.commitHistorySnapshot);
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

  const checkerPattern = useMemo(
    () => createCheckerboardPattern(transparencyBg),
    [transparencyBg]
  );

  // Measure container dynamically and keep fit accurate when viewport changes right after opening/switching image
  const pendingFitRef = useRef(false);
  useEffect(() => {
    if (image) {
      pendingFitRef.current = true;
    }
  }, [image?.path]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const syncSize = (width: number, height: number) => {
      const nextW = Math.max(100, Math.floor(width));
      const nextH = Math.max(100, Math.floor(height));
      const prev = useEditorStore.getState().viewportSize;
      if (prev.width === nextW && prev.height === nextH) return;
      setViewportSize({ width: nextW, height: nextH });
      if (pendingFitRef.current && useEditorStore.getState().image) {
        pendingFitRef.current = false;
        const st = useEditorStore.getState();
        if (st.preferences.openZoomMode === "100") st.zoomTo100();
        else st.fitToScreen();
      }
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

  const mipmapPyramid = useMemo(
    () => (htmlImage ? new MipmapPyramid(htmlImage) : null),
    [htmlImage]
  );

  useEffect(() => {
    return () => {
      mipmapPyramid?.dispose();
    };
  }, [mipmapPyramid]);

  // Keep Canvas 2D smoothing quality at "high" when smoothing is enabled
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const rawCtx = layer.getContext()._context as CanvasRenderingContext2D | undefined;
    if (rawCtx && "imageSmoothingQuality" in rawCtx) {
      rawCtx.imageSmoothingQuality = "high";
    }
    layer.batchDraw();
  }, [pixelArtMode, viewportSize, image]);

  const devicePixelRatio =
    typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;

  const displayImage = useMemo(() => {
    if (!htmlImage) return null;
    if (!mipmapPyramid) return htmlImage;
    return mipmapPyramid.getSourceForScale(zoom * devicePixelRatio, pixelArtMode);
  }, [htmlImage, mipmapPyramid, zoom, devicePixelRatio, pixelArtMode]);

  const orientedSize = useMemo(
    () => (image ? getOrientedSize(image.width, image.height, rotation) : null),
    [image, rotation]
  );

  const spritePreview = useMemo(() => {
    if (!orientedSize || activeTool !== "sprite") return null;
    return computeSpriteGridPreview(orientedSize.width, orientedSize.height, sprite);
  }, [activeTool, orientedSize, sprite]);

  const getModifiers = useCallback(
    (evt: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean }): ModifierFlags => ({
      shift: evt.shiftKey,
      center: isCenterModifierActive(evt),
    }),
    []
  );

  // Keyboard: Space pan, tool shortcuts (M, G, T, H), arrows nudge, Delete removes area, Escape clears
  useEffect(() => {
    const isInputFocused = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return tag === "input" || tag === "textarea" || tag === "select";
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isInputFocused(e.target)) return;
      const state = useEditorStore.getState();
      if (isAnyModalOpen(state)) return;

      if (e.code === "Space") {
        e.preventDefault();
        spacePressedRef.current = true;
        setSpacePressed(true);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === "m") {
          setActiveTool("rectangle");
          return;
        }
        if (k === "g") {
          setActiveTool("sprite");
          return;
        }
        if (k === "t") {
          setActiveTool("trim");
          return;
        }
        if (k === "h") {
          setActiveTool("hand");
          return;
        }
      }

      if (e.key === "Escape") {
        if (state.selection) {
          e.preventDefault();
          setSelection(null, true);
        }
        return;
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        if (state.selection) {
          e.preventDefault();
          removeActiveCropArea();
        }
        return;
      }

      if (!state.selection || !state.image || state.activeTool !== "rectangle") {
        return;
      }
      const step = e.shiftKey ? 10 : 1;
      let dx = 0;
      let dy = 0;
      if (e.key === "ArrowLeft") dx = -step;
      else if (e.key === "ArrowRight") dx = step;
      else if (e.key === "ArrowUp") dy = -step;
      else if (e.key === "ArrowDown") dy = step;
      else return;

      e.preventDefault();
      const bounds = getOrientedSize(
        state.image.width,
        state.image.height,
        state.rotation
      );
      setSelection(moveRect(state.selection, dx, dy, bounds), true);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        spacePressedRef.current = false;
        setSpacePressed(false);
      }
    };

    const onBlur = () => {
      spacePressedRef.current = false;
      setSpacePressed(false);
      interactionRef.current = null;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [removeActiveCropArea, setActiveTool, setSelection]);

  const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (!image || !orientedSize) return;
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const evt = e.evt;
    const isMiddleClick = evt.button === 1;
    const isLeftClick = evt.button === 0;

    if (
      isMiddleClick ||
      (isLeftClick && (spacePressedRef.current || activeTool === "hand"))
    ) {
      interactionRef.current = {
        type: "pan",
        startScreen: { x: evt.clientX, y: evt.clientY },
        startStagePos: { ...liveStagePosRef.current },
      };
      setCursorStyle("grabbing");
      return;
    }

    if (!isLeftClick || activeTool !== "rectangle") return;

    const imgPt = screenToImagePoint(
      pointer,
      liveStagePosRef.current,
      liveZoomRef.current
    );

    if (selection) {
      const hitHandle = hitTestHandle(imgPt, selection, liveZoomRef.current);
      if (hitHandle) {
        interactionRef.current = {
          type: "resize",
          handle: hitHandle,
          startRect: { ...selection },
        };
        setCursorStyle(HANDLE_CURSORS[hitHandle]);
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

    // Clicking inside an inactive numbered area selects and starts moving it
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

    // Start drawing a new rectangle
    const clampedAnchor: Point = {
      x: clamp(imgPt.x, 0, orientedSize.width),
      y: clamp(imgPt.y, 0, orientedSize.height),
    };
    interactionRef.current = {
      type: "draw",
      anchor: clampedAnchor,
      lastImgPoint: clampedAnchor,
    };
    setCursorStyle("crosshair");
  };

  const handleMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (!image || !orientedSize) return;
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const imgPt = screenToImagePoint(
      pointer,
      liveStagePosRef.current,
      liveZoomRef.current
    );
    setCursorPos({
      x: clamp(Math.floor(imgPt.x), 0, orientedSize.width),
      y: clamp(Math.floor(imgPt.y), 0, orientedSize.height),
    });

    const interaction = interactionRef.current;
    if (!interaction) {
      if (spacePressedRef.current || activeTool === "hand") {
        setCursorStyle("grab");
      } else if (activeTool !== "rectangle") {
        setCursorStyle("default");
      } else if (selection) {
        const hitHandle = hitTestHandle(imgPt, selection, liveZoomRef.current);
        if (hitHandle) {
          setCursorStyle(HANDLE_CURSORS[hitHandle]);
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

    if (interaction.type === "pan") {
      const dx = e.evt.clientX - interaction.startScreen.x;
      const dy = e.evt.clientY - interaction.startScreen.y;
      const nextPos = {
        x: Math.round(interaction.startStagePos.x + dx),
        y: Math.round(interaction.startStagePos.y + dy),
      };
      liveStagePosRef.current = nextPos;
      setZoomAndPos(liveZoomRef.current, nextPos);
      return;
    }

    const mods = getModifiers(e.evt);

    if (interaction.type === "draw") {
      if (spacePressedRef.current) {
        const ddx = imgPt.x - interaction.lastImgPoint.x;
        const ddy = imgPt.y - interaction.lastImgPoint.y;
        interaction.anchor = {
          x: interaction.anchor.x + ddx,
          y: interaction.anchor.y + ddy,
        };
      }
      interaction.lastImgPoint = imgPt;
      const nextRect = computeDrawnRect(
        interaction.anchor,
        imgPt,
        orientedSize,
        mods
      );
      setSelection(nextRect, false);
      return;
    }

    if (interaction.type === "move") {
      const dx = imgPt.x - interaction.startImgPoint.x;
      const dy = imgPt.y - interaction.startImgPoint.y;
      setSelection(moveRect(interaction.startRect, dx, dy, orientedSize), false);
      return;
    }

    if (interaction.type === "resize") {
      const nextRect = resizeRectByHandle(
        interaction.startRect,
        interaction.handle,
        imgPt,
        orientedSize,
        mods
      );
      setSelection(nextRect, false);
    }
  };

  const finishInteraction = useCallback(() => {
    const interaction = interactionRef.current;
    if (!interaction) return;
    if (
      interaction.type === "draw" ||
      interaction.type === "move" ||
      interaction.type === "resize"
    ) {
      commitHistorySnapshot();
    }
    interactionRef.current = null;
    if (spacePressedRef.current || activeTool === "hand") {
      setCursorStyle("grab");
    } else if (activeTool === "rectangle") {
      setCursorStyle("crosshair");
    } else {
      setCursorStyle("default");
    }
  }, [activeTool, commitHistorySnapshot]);

  useEffect(() => {
    window.addEventListener("mouseup", finishInteraction);
    return () => window.removeEventListener("mouseup", finishInteraction);
  }, [finishInteraction]);

  const placement = image
    ? getKonvaImagePlacement(image.width, image.height, rotation)
    : null;
  const flipGroup = orientedSize
    ? getKonvaFlipGroupProps(orientedSize.width, orientedSize.height, flipH, flipV)
    : null;

  const handleSize = 8 / zoom;
  const strokeWidth = 1.5 / zoom;
  const isRectOverlayVisible = activeTool === "rectangle" || activeTool === "hand";

  return (
    <div
      ref={containerRef}
      className="canvas-viewport"
      style={{
        cursor: image ? (spacePressed ? "grab" : cursorStyle) : "default",
      }}
    >
      {!image && (
        <div className="empty-state">
          <div className="empty-content">
            <img src={appIconUrl} alt="" className="empty-icon" draggable={false} />
            <h2>{t("canvas.emptyTitle")}</h2>
            <p>{t("canvas.emptyDesc")}</p>
            <button
              type="button"
              className="btn-export-primary btn-empty-open"
              onClick={onOpenImageDialog}
            >
              {t("canvas.emptyOpen")}
            </button>
            <span className="empty-formats">PNG, JPEG, WebP, BMP, TIFF, GIF, ICO</span>
          </div>
        </div>
      )}

      {image && imageLoading && (
        <div className="loading-badge">{t("canvas.loading")}</div>
      )}

      {image && orientedSize && placement && flipGroup && (
        <Stage
          ref={stageRef}
          width={viewportSize.width}
          height={viewportSize.height}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setCursorPos(null)}
        >
          <Layer ref={layerRef} imageSmoothingEnabled={!pixelArtMode}>
            <Group x={stagePos.x} y={stagePos.y} scaleX={zoom} scaleY={zoom}>
              {/* Transparency checkerboard */}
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

              {/* Original image with lossless rotation and flips */}
              {displayImage && (
                <Group
                  x={flipGroup.x}
                  y={flipGroup.y}
                  scaleX={flipGroup.scaleX}
                  scaleY={flipGroup.scaleY}
                >
                  <KonvaImage
                    image={displayImage}
                    x={placement.x}
                    y={placement.y}
                    width={image.width}
                    height={image.height}
                    rotation={placement.rotation}
                    perfectDrawEnabled={false}
                  />
                </Group>
              )}

              {/* Subtle 1px image frame */}
              <KonvaRect
                x={0}
                y={0}
                width={orientedSize.width}
                height={orientedSize.height}
                stroke={isLightTheme ? "#9aa5b4" : "#4a4a4a"}
                strokeWidth={1 / zoom}
                listening={false}
                perfectDrawEnabled={false}
              />

              {/* Pixel grid overlay in Pixel Art Mode at high zoom (>= 600%) */}
              {pixelArtMode && zoom >= 6 && (() => {
                const startX = Math.max(0, Math.floor(-stagePos.x / zoom));
                const endX = Math.min(
                  orientedSize.width,
                  Math.ceil((viewportSize.width - stagePos.x) / zoom)
                );
                const startY = Math.max(0, Math.floor(-stagePos.y / zoom));
                const endY = Math.min(
                  orientedSize.height,
                  Math.ceil((viewportSize.height - stagePos.y) / zoom)
                );
                const lines: React.ReactNode[] = [];
                const gridStroke = isLightTheme
                  ? "rgba(0, 0, 0, 0.16)"
                  : "rgba(255, 255, 255, 0.14)";
                for (let x = startX; x <= endX; x++) {
                  lines.push(
                    <Line
                      key={`px-x-${x}`}
                      points={[x, startY, x, endY]}
                      stroke={gridStroke}
                      strokeWidth={1 / zoom}
                      listening={false}
                      perfectDrawEnabled={false}
                    />
                  );
                }
                for (let y = startY; y <= endY; y++) {
                  lines.push(
                    <Line
                      key={`px-y-${y}`}
                      points={[startX, y, endX, y]}
                      stroke={gridStroke}
                      strokeWidth={1 / zoom}
                      listening={false}
                      perfectDrawEnabled={false}
                    />
                  );
                }
                return <Group listening={false}>{lines}</Group>;
              })()}

              {/* Dimmed backdrop when single rect selection is active */}
              {isRectOverlayVisible &&
                areas.length === 1 &&
                selection &&
                doesRectFitSize(selection, orientedSize) && (
                  <Group listening={false}>
                    <KonvaRect
                      x={0}
                      y={0}
                      width={orientedSize.width}
                      height={selection.y}
                      fill="rgba(0, 0, 0, 0.48)"
                      perfectDrawEnabled={false}
                    />
                    <KonvaRect
                      x={0}
                      y={selection.y + selection.height}
                      width={orientedSize.width}
                      height={orientedSize.height - (selection.y + selection.height)}
                      fill="rgba(0, 0, 0, 0.48)"
                      perfectDrawEnabled={false}
                    />
                    <KonvaRect
                      x={0}
                      y={selection.y}
                      width={selection.x}
                      height={selection.height}
                      fill="rgba(0, 0, 0, 0.48)"
                      perfectDrawEnabled={false}
                    />
                    <KonvaRect
                      x={selection.x + selection.width}
                      y={selection.y}
                      width={orientedSize.width - (selection.x + selection.width)}
                      height={selection.height}
                      fill="rgba(0, 0, 0, 0.48)"
                      perfectDrawEnabled={false}
                    />
                  </Group>
                )}

              {/* Rectangular selection areas */}
              {isRectOverlayVisible &&
                areas.map((area, idx) => {
                  const isActive = idx === activeAreaIndex;
                  const fits = doesRectFitSize(area, orientedSize);
                  const strokeColor = !fits
                    ? "#f59e0b"
                    : isActive
                      ? "#1473e6"
                      : "#7cb7ff";
                  const badgeSize = 18 / zoom;

                  return (
                    <Group key={idx} listening={false}>
                      <KonvaRect
                        x={area.x}
                        y={area.y}
                        width={area.width}
                        height={area.height}
                        fill={
                          areas.length > 1
                            ? isActive
                              ? "rgba(20, 115, 230, 0.1)"
                              : "rgba(124, 183, 255, 0.06)"
                            : undefined
                        }
                        stroke={strokeColor}
                        strokeWidth={strokeWidth}
                        perfectDrawEnabled={false}
                      />
                      <KonvaRect
                        x={area.x}
                        y={area.y}
                        width={area.width}
                        height={area.height}
                        stroke="#ffffff"
                        strokeWidth={strokeWidth}
                        dash={[6 / zoom, 6 / zoom]}
                        perfectDrawEnabled={false}
                      />

                      {areas.length > 1 && (
                        <Group x={area.x} y={area.y}>
                          <KonvaRect
                            x={0}
                            y={0}
                            width={badgeSize}
                            height={badgeSize}
                            fill={isActive ? "#1473e6" : "#3a3a3a"}
                            stroke="#ffffff"
                            strokeWidth={1 / zoom}
                            perfectDrawEnabled={false}
                          />
                          <KonvaText
                            x={0}
                            y={2 / zoom}
                            width={badgeSize}
                            text={String(idx + 1)}
                            align="center"
                            fontSize={11 / zoom}
                            fontStyle="bold"
                            fill="#ffffff"
                            perfectDrawEnabled={false}
                          />
                        </Group>
                      )}
                    </Group>
                  );
                })}

              {/* Resize handles on active area */}
              {activeTool === "rectangle" &&
                selection &&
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
                      strokeWidth={1.25 / zoom}
                      listening={false}
                      perfectDrawEnabled={false}
                    />
                  );
                })}

              {/* Sprite Sheet Grid Preview (single viewport-culled Shape for O(visible) speed) */}
              {activeTool === "sprite" && spritePreview && !spritePreview.error && (
                <Group listening={false}>
                  <Shape
                    listening={false}
                    perfectDrawEnabled={false}
                    sceneFunc={(ctx) => {
                      const {
                        startX,
                        startY,
                        columns,
                        rows,
                        cellWidth,
                        cellHeight,
                        spacing,
                        exceedsSafeLimit,
                      } = spritePreview;
                      const stepX = cellWidth + spacing;
                      const stepY = cellHeight + spacing;
                      const usedW = columns * cellWidth + (columns - 1) * spacing;
                      const usedH = rows * cellHeight + (rows - 1) * spacing;

                      ctx.lineWidth = 1 / zoom;
                      ctx.strokeStyle = exceedsSafeLimit
                        ? "rgba(245, 158, 11, 0.9)"
                        : "rgba(56, 189, 248, 0.9)";

                      // When cells are smaller than 4 screen px (or exceed safe limit),
                      // draw only the outer grid area outline so the image stays visible and responsive.
                      if (exceedsSafeLimit || isSpriteGridDenseAtZoom(spritePreview, zoom)) {
                        ctx.beginPath();
                        ctx.setLineDash([6 / zoom, 4 / zoom]);
                        ctx.rect(startX, startY, usedW, usedH);
                        ctx.stroke();
                        ctx.setLineDash([]);
                        return;
                      }

                      // Viewport culling in image coordinates
                      const viewLeft = -stagePos.x / zoom;
                      const viewTop = -stagePos.y / zoom;
                      const viewRight = (viewportSize.width - stagePos.x) / zoom;
                      const viewBottom = (viewportSize.height - stagePos.y) / zoom;

                      const firstCol = Math.max(
                        0,
                        Math.floor((viewLeft - startX) / stepX)
                      );
                      const lastCol = Math.min(
                        columns - 1,
                        Math.ceil((viewRight - startX) / stepX)
                      );
                      const firstRow = Math.max(
                        0,
                        Math.floor((viewTop - startY) / stepY)
                      );
                      const lastRow = Math.min(
                        rows - 1,
                        Math.ceil((viewBottom - startY) / stepY)
                      );

                      if (firstCol > lastCol || firstRow > lastRow) return;

                      ctx.beginPath();
                      if (spacing === 0) {
                        // Draw shared grid lines instead of 4 borders per cell
                        const xMin = startX + firstCol * cellWidth;
                        const xMax = startX + (lastCol + 1) * cellWidth;
                        const yMin = startY + firstRow * cellHeight;
                        const yMax = startY + (lastRow + 1) * cellHeight;

                        for (let c = firstCol; c <= lastCol + 1; c++) {
                          const x = startX + c * cellWidth;
                          ctx.moveTo(x, yMin);
                          ctx.lineTo(x, yMax);
                        }
                        for (let r = firstRow; r <= lastRow + 1; r++) {
                          const y = startY + r * cellHeight;
                          ctx.moveTo(xMin, y);
                          ctx.lineTo(xMax, y);
                        }
                      } else {
                        for (let r = firstRow; r <= lastRow; r++) {
                          const y = startY + r * stepY;
                          for (let c = firstCol; c <= lastCol; c++) {
                            const x = startX + c * stepX;
                            ctx.rect(x, y, cellWidth, cellHeight);
                          }
                        }
                      }
                      ctx.stroke();
                    }}
                  />
                  {!spritePreview.isExact && (
                    <KonvaRect
                      x={0}
                      y={0}
                      width={orientedSize.width}
                      height={orientedSize.height}
                      stroke="#f59e0b"
                      strokeWidth={2 / zoom}
                      dash={[6 / zoom, 4 / zoom]}
                      listening={false}
                      perfectDrawEnabled={false}
                    />
                  )}
                </Group>
              )}

              {/* Tight Trim Bounds Preview */}
              {activeTool === "trim" && trimPreviewBounds && (
                <Group listening={false}>
                  <KonvaRect
                    x={0}
                    y={0}
                    width={orientedSize.width}
                    height={trimPreviewBounds.y}
                    fill="rgba(0, 0, 0, 0.48)"
                    perfectDrawEnabled={false}
                  />
                  <KonvaRect
                    x={0}
                    y={trimPreviewBounds.y + trimPreviewBounds.height}
                    width={orientedSize.width}
                    height={
                      orientedSize.height -
                      (trimPreviewBounds.y + trimPreviewBounds.height)
                    }
                    fill="rgba(0, 0, 0, 0.48)"
                    perfectDrawEnabled={false}
                  />
                  <KonvaRect
                    x={0}
                    y={trimPreviewBounds.y}
                    width={trimPreviewBounds.x}
                    height={trimPreviewBounds.height}
                    fill="rgba(0, 0, 0, 0.48)"
                    perfectDrawEnabled={false}
                  />
                  <KonvaRect
                    x={trimPreviewBounds.x + trimPreviewBounds.width}
                    y={trimPreviewBounds.y}
                    width={
                      orientedSize.width -
                      (trimPreviewBounds.x + trimPreviewBounds.width)
                    }
                    height={trimPreviewBounds.height}
                    fill="rgba(0, 0, 0, 0.48)"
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
                </Group>
              )}
            </Group>
          </Layer>
        </Stage>
      )}
    </div>
  );
};
