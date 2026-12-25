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
}

export interface SpriteCellCount {
  totalCells: number;
  nonEmptyCells: number;
  skippedCells: number;
}

export interface ToastMessage {
  kind: "success" | "warning" | "error";
  title: string;
  detail?: string;
}

export type ActiveTool = "rectangle" | "hand" | "sprite" | "trim";
export type ExportModalMode = "active" | "batch";

const STORAGE_OUTPUT_DIR_KEY = "smart-cutter.outputDir";
const STORAGE_SAVE_JSON_KEY = "smart-cutter.trimSaveJson";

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
    // Ignore in non-browser test environments
  }
}

export function doesRectFitSize(rect: Rect, size: Size): boolean {
  return (
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.width > 0 &&
    rect.height > 0 &&
    rect.x + rect.width <= size.width &&
    rect.y + rect.height <= size.height
  );
}

interface EditorState {
  images: ImageInfo[];
  activeImageIndex: number;
  image: ImageInfo | null;
  activeTool: ActiveTool;
  rotation: Rotation;
  flipH: boolean;
  flipV: boolean;
  zoom: number;
  stagePos: Point;
  viewportSize: Size;
  selection: Rect | null;
  keepArea: boolean;
  cursorPos: Point | null;
  outputDir: string;
  outputName: string;
  sprite: SpriteSettings;
  spriteCount: SpriteCellCount | null;
  spriteCountLoading: boolean;
  trim: TrimSettings;
  trimPreviewBounds: TrimBounds | null;
  trimPreviewLoading: boolean;
  exportModalOpen: boolean;
  exportModalMode: ExportModalMode;
  isExporting: boolean;
  toast: ToastMessage | null;

  setImage: (info: ImageInfo) => void;
  addImages: (infos: ImageInfo[]) => void;
  selectImageIndex: (index: number) => void;
  removeImageAt: (index: number) => void;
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
  setKeepArea: (keep: boolean) => void;
  setCursorPos: (pos: Point | null) => void;
  setOutputDir: (dir: string) => void;
  setOutputName: (name: string) => void;
  updateSprite: (patch: Partial<SpriteSettings>) => void;
  resetSprite: () => void;
  setSpriteCount: (count: SpriteCellCount | null) => void;
  setSpriteCountLoading: (loading: boolean) => void;
  updateTrim: (patch: Partial<TrimSettings>) => void;
  setTrimPreviewBounds: (bounds: TrimBounds | null) => void;
  setTrimPreviewLoading: (loading: boolean) => void;
  openExportModal: (mode?: ExportModalMode) => void;
  closeExportModal: () => void;
  setExporting: (exporting: boolean) => void;
  setToast: (toast: ToastMessage | null) => void;
}

export const useEditorStore = create<EditorState>((set) => ({
  images: [],
  activeImageIndex: -1,
  image: null,
  activeTool: "rectangle",
  rotation: 0,
  flipH: false,
  flipV: false,
  zoom: 1,
  stagePos: { x: 0, y: 0 },
  viewportSize: { width: 800, height: 600 },
  selection: null,
  keepArea: false,
  cursorPos: null,
  outputDir: loadStoredString(STORAGE_OUTPUT_DIR_KEY),
  outputName: "",
  sprite: { ...DEFAULT_SPRITE_SETTINGS },
  spriteCount: null,
  spriteCountLoading: false,
  trim: {
    alphaThreshold: 0,
    margin: 0,
    saveJson: loadStoredString(STORAGE_SAVE_JSON_KEY) === "true",
  },
  trimPreviewBounds: null,
  trimPreviewLoading: false,
  exportModalOpen: false,
  exportModalMode: "active",
  isExporting: false,
  toast: null,

  setImage: (info) =>
    set((state) => {
      const fitted = computeFitView(
        { width: info.width, height: info.height },
        state.viewportSize
      );
      return {
        images: [info],
        activeImageIndex: 0,
        image: info,
        rotation: 0,
        flipH: false,
        flipV: false,
        zoom: fitted.zoom,
        stagePos: fitted.stagePos,
        selection: state.keepArea ? state.selection : null,
        trimPreviewBounds: null,
        spriteCount: null,
        outputName: info.stem,
        toast: null,
      };
    }),

  addImages: (infos) =>
    set((state) => {
      if (infos.length === 0) return state;
      const existingByPath = new Map(state.images.map((img, i) => [img.path, i]));
      const nextImages = [...state.images];
      let targetIndex = -1;

      for (const info of infos) {
        const existingIdx = existingByPath.get(info.path);
        if (existingIdx !== undefined) {
          if (targetIndex === -1) targetIndex = existingIdx;
        } else {
          if (targetIndex === -1) targetIndex = nextImages.length;
          existingByPath.set(info.path, nextImages.length);
          nextImages.push(info);
        }
      }

      const active = nextImages[targetIndex];
      const fitted = computeFitView(
        { width: active.width, height: active.height },
        state.viewportSize
      );

      return {
        images: nextImages,
        activeImageIndex: targetIndex,
        image: active,
        rotation: 0,
        flipH: false,
        flipV: false,
        zoom: fitted.zoom,
        stagePos: fitted.stagePos,
        selection: state.keepArea ? state.selection : null,
        trimPreviewBounds: null,
        spriteCount: null,
        outputName: active.stem,
      };
    }),

  selectImageIndex: (index) =>
    set((state) => {
      if (index < 0 || index >= state.images.length) return state;
      if (index === state.activeImageIndex) return state;
      const active = state.images[index];
      const fitted = computeFitView(
        { width: active.width, height: active.height },
        state.viewportSize
      );
      return {
        activeImageIndex: index,
        image: active,
        rotation: 0,
        flipH: false,
        flipV: false,
        zoom: fitted.zoom,
        stagePos: fitted.stagePos,
        selection: state.keepArea ? state.selection : null,
        trimPreviewBounds: null,
        spriteCount: null,
        outputName: active.stem,
      };
    }),

  removeImageAt: (index) =>
    set((state) => {
      if (index < 0 || index >= state.images.length) return state;
      const nextImages = state.images.filter((_, i) => i !== index);
      if (nextImages.length === 0) {
        return {
          images: [],
          activeImageIndex: -1,
          image: null,
          rotation: 0,
          flipH: false,
          flipV: false,
          selection: state.keepArea ? state.selection : null,
          trimPreviewBounds: null,
          spriteCount: null,
          cursorPos: null,
          outputName: "",
        };
      }
      const nextIndex = Math.min(state.activeImageIndex, nextImages.length - 1);
      const active = nextImages[Math.max(0, nextIndex)];
      const fitted = computeFitView(
        { width: active.width, height: active.height },
        state.viewportSize
      );
      return {
        images: nextImages,
        activeImageIndex: Math.max(0, nextIndex),
        image: active,
        rotation: 0,
        flipH: false,
        flipV: false,
        zoom: fitted.zoom,
        stagePos: fitted.stagePos,
        selection: state.keepArea ? state.selection : null,
        trimPreviewBounds: null,
        spriteCount: null,
        outputName: active.stem,
      };
    }),

  clearImage: () =>
    set({
      images: [],
      activeImageIndex: -1,
      image: null,
      rotation: 0,
      flipH: false,
      flipV: false,
      selection: null,
      trimPreviewBounds: null,
      spriteCount: null,
      cursorPos: null,
      toast: null,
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

  setKeepArea: (keepArea) => set({ keepArea }),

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

  resetSprite: () =>
    set({
      sprite: { ...DEFAULT_SPRITE_SETTINGS },
    }),

  setSpriteCount: (spriteCount) => set({ spriteCount }),
  setSpriteCountLoading: (spriteCountLoading) => set({ spriteCountLoading }),

  updateTrim: (patch) =>
    set((state) => {
      const next = { ...state.trim, ...patch };
      if (patch.saveJson !== undefined) {
        saveStoredString(STORAGE_SAVE_JSON_KEY, String(patch.saveJson));
      }
      return { trim: next };
    }),

  setTrimPreviewBounds: (trimPreviewBounds) => set({ trimPreviewBounds }),
  setTrimPreviewLoading: (trimPreviewLoading) => set({ trimPreviewLoading }),

  openExportModal: (mode = "active") =>
    set({ exportModalOpen: true, exportModalMode: mode }),

  closeExportModal: () => set({ exportModalOpen: false }),

  setExporting: (isExporting) => set({ isExporting }),
  setToast: (toast) => set({ toast }),
}));
