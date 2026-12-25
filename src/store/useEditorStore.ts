import { create } from "zustand";
import {
  computeCenteredZoom,
  computeFitView,
  flipRectHorizontal,
  flipRectVertical,
  getOrientedSize,
  Point,
  Rect,
  rotateCCW,
  rotateCW,
  rotateRect90CCW,
  rotateRect90CW,
  Rotation,
  Size,
} from "../tools/rectangle/rectMath";
import {
  DEFAULT_SPRITE_SETTINGS,
  SpriteSettings,
} from "../tools/sprite/spriteMath";

export interface ImageInfo {
  path: string;
  fileName: string;
  stem: string;
  width: number;
  height: number;
  format: string;
}

export interface ExportResult {
  outputPath: string;
  fileName: string;
  width: number;
  height: number;
}

export interface TrimBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  imageWidth: number;
  imageHeight: number;
}

export interface TrimSettings {
  alphaThreshold: number;
  margin: number;
  saveJson: boolean;
  commonBoxFiles: string[];
}

export interface ExportFeedback {
  title: string;
  detail: string;
  path: string;
}

export type ActiveTool = "rectangle" | "hand" | "sprite" | "trim";

const STORAGE_OUTPUT_DIR_KEY = "smart-cutter.outputDir";

function loadStoredString(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function saveStoredString(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors in non-browser test environments
  }
}

interface EditorState {
  image: ImageInfo | null;
  activeTool: ActiveTool;
  rotation: Rotation;
  flipH: boolean;
  flipV: boolean;
  zoom: number;
  stagePos: Point;
  viewportSize: Size;
  selection: Rect | null;
  cursorPos: Point | null;
  outputDir: string;
  outputName: string;
  sprite: SpriteSettings;
  trim: TrimSettings;
  trimPreviewBounds: TrimBounds | null;
  trimPreviewLoading: boolean;
  isExporting: boolean;
  lastFeedback: ExportFeedback | null;
  error: string | null;

  setImage: (info: ImageInfo) => void;
  clearImage: () => void;
  setActiveTool: (tool: ActiveTool) => void;
  rotateRight: () => void;
  rotateLeft: () => void;
  flipHorizontal: () => void;
  flipVertical: () => void;
  setViewportSize: (size: Size) => void;
  setZoomAndPos: (zoom: number, stagePos: Point) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  zoomTo100: () => void;
  fitToScreen: () => void;
  setSelection: (rect: Rect | null) => void;
  setCursorPos: (pos: Point | null) => void;
  setOutputDir: (dir: string) => void;
  setOutputName: (name: string) => void;
  updateSprite: (patch: Partial<SpriteSettings>) => void;
  updateTrim: (patch: Partial<TrimSettings>) => void;
  setTrimPreviewBounds: (bounds: TrimBounds | null) => void;
  setTrimPreviewLoading: (loading: boolean) => void;
  setExporting: (exporting: boolean) => void;
  setLastFeedback: (feedback: ExportFeedback | null) => void;
  setError: (err: string | null) => void;
}

export const useEditorStore = create<EditorState>((set) => ({
  image: null,
  activeTool: "rectangle",
  rotation: 0,
  flipH: false,
  flipV: false,
  zoom: 1,
  stagePos: { x: 0, y: 0 },
  viewportSize: { width: 800, height: 600 },
  selection: null,
  cursorPos: null,
  outputDir: loadStoredString(STORAGE_OUTPUT_DIR_KEY),
  outputName: "",
  sprite: { ...DEFAULT_SPRITE_SETTINGS },
  trim: {
    alphaThreshold: 0,
    margin: 0,
    saveJson: false,
    commonBoxFiles: [],
  },
  trimPreviewBounds: null,
  trimPreviewLoading: false,
  isExporting: false,
  lastFeedback: null,
  error: null,

  setImage: (info) =>
    set((state) => {
      const fitted = computeFitView(
        { width: info.width, height: info.height },
        state.viewportSize
      );
      return {
        image: info,
        rotation: 0,
        flipH: false,
        flipV: false,
        zoom: fitted.zoom,
        stagePos: fitted.stagePos,
        selection: null,
        trimPreviewBounds: null,
        outputName: info.stem,
        lastFeedback: null,
        error: null,
      };
    }),

  clearImage: () =>
    set({
      image: null,
      rotation: 0,
      flipH: false,
      flipV: false,
      selection: null,
      trimPreviewBounds: null,
      cursorPos: null,
      lastFeedback: null,
      error: null,
    }),

  setActiveTool: (activeTool) => set({ activeTool }),

  rotateRight: () =>
    set((state) => {
      if (!state.image) return state;
      const prevSize = getOrientedSize(
        state.image.width,
        state.image.height,
        state.rotation
      );
      const nextRot = rotateCW(state.rotation);
      const nextSize = getOrientedSize(
        state.image.width,
        state.image.height,
        nextRot
      );
      const nextSel = state.selection
        ? rotateRect90CW(state.selection, prevSize.width, prevSize.height)
        : null;
      const fitted = computeFitView(nextSize, state.viewportSize);
      return {
        rotation: nextRot,
        flipH: state.flipV,
        flipV: state.flipH,
        selection: nextSel,
        zoom: fitted.zoom,
        stagePos: fitted.stagePos,
      };
    }),

  rotateLeft: () =>
    set((state) => {
      if (!state.image) return state;
      const prevSize = getOrientedSize(
        state.image.width,
        state.image.height,
        state.rotation
      );
      const nextRot = rotateCCW(state.rotation);
      const nextSize = getOrientedSize(
        state.image.width,
        state.image.height,
        nextRot
      );
      const nextSel = state.selection
        ? rotateRect90CCW(state.selection, prevSize.width, prevSize.height)
        : null;
      const fitted = computeFitView(nextSize, state.viewportSize);
      return {
        rotation: nextRot,
        flipH: state.flipV,
        flipV: state.flipH,
        selection: nextSel,
        zoom: fitted.zoom,
        stagePos: fitted.stagePos,
      };
    }),

  flipHorizontal: () =>
    set((state) => {
      if (!state.image) return state;
      const size = getOrientedSize(
        state.image.width,
        state.image.height,
        state.rotation
      );
      return {
        flipH: !state.flipH,
        selection: state.selection
          ? flipRectHorizontal(state.selection, size.width)
          : null,
      };
    }),

  flipVertical: () =>
    set((state) => {
      if (!state.image) return state;
      const size = getOrientedSize(
        state.image.width,
        state.image.height,
        state.rotation
      );
      return {
        flipV: !state.flipV,
        selection: state.selection
          ? flipRectVertical(state.selection, size.height)
          : null,
      };
    }),

  setViewportSize: (viewportSize) => set({ viewportSize }),

  setZoomAndPos: (zoom, stagePos) => set({ zoom, stagePos }),

  zoomIn: () =>
    set((state) => {
      if (!state.image) return state;
      return computeCenteredZoom(
        state.zoom,
        state.stagePos,
        state.zoom * 1.25,
        state.viewportSize
      );
    }),

  zoomOut: () =>
    set((state) => {
      if (!state.image) return state;
      return computeCenteredZoom(
        state.zoom,
        state.stagePos,
        state.zoom / 1.25,
        state.viewportSize
      );
    }),

  zoomTo100: () =>
    set((state) => {
      if (!state.image) return state;
      const size = getOrientedSize(
        state.image.width,
        state.image.height,
        state.rotation
      );
      return {
        zoom: 1,
        stagePos: {
          x: Math.round((state.viewportSize.width - size.width) / 2),
          y: Math.round((state.viewportSize.height - size.height) / 2),
        },
      };
    }),

  fitToScreen: () =>
    set((state) => {
      if (!state.image) return state;
      const size = getOrientedSize(
        state.image.width,
        state.image.height,
        state.rotation
      );
      return computeFitView(size, state.viewportSize);
    }),

  setSelection: (selection) => set({ selection }),

  setCursorPos: (cursorPos) => set({ cursorPos }),

  setOutputDir: (outputDir) => {
    saveStoredString(STORAGE_OUTPUT_DIR_KEY, outputDir);
    set({ outputDir });
  },

  setOutputName: (outputName) => set({ outputName }),

  updateSprite: (patch) =>
    set((state) => ({
      sprite: { ...state.sprite, ...patch },
    })),

  updateTrim: (patch) =>
    set((state) => ({
      trim: { ...state.trim, ...patch },
    })),

  setTrimPreviewBounds: (trimPreviewBounds) => set({ trimPreviewBounds }),
  setTrimPreviewLoading: (trimPreviewLoading) => set({ trimPreviewLoading }),

  setExporting: (isExporting) => set({ isExporting }),
  setLastFeedback: (lastFeedback) => set({ lastFeedback }),
  setError: (error) => set({ error }),
}));
