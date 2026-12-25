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

export interface ImageDocState {
  selection: Rect | null;
  rotation: Rotation;
  flipH: boolean;
  flipV: boolean;
  dirty: boolean;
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

export interface CloseQueueState {
  mode: "image" | "app";
  queue: string[];
  total: number;
  processed: number;
  awaitingExport: boolean;
}

export type CloseQueueOutcome = "close-app" | "continue" | "done";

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

export function createDefaultDocState(): ImageDocState {
  return {
    selection: null,
    rotation: 0,
    flipH: false,
    flipV: false,
    dirty: false,
  };
}

export function isDocDirty(doc?: ImageDocState): boolean {
  return Boolean(doc?.dirty);
}

export function getDirtyImagePaths(
  images: ImageInfo[],
  docStates: Record<string, ImageDocState>
): string[] {
  return images
    .filter((img) => isDocDirty(docStates[img.path]))
    .map((img) => img.path);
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
  docStates: Record<string, ImageDocState>;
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
  closeQueue: CloseQueueState | null;
  isExporting: boolean;
  toast: ToastMessage | null;

  setImage: (info: ImageInfo) => void;
  addImages: (infos: ImageInfo[]) => void;
  selectImageIndex: (index: number) => void;
  reorderImages: (fromIndex: number, toIndex: number) => void;
  removeImageAt: (index: number) => void;
  requestCloseImage: (index: number) => boolean;
  requestCloseApp: () => boolean;
  beginExportForCloseQueue: () => void;
  completeExportForCloseQueue: () => CloseQueueOutcome;
  discardCurrentInCloseQueue: () => CloseQueueOutcome;
  discardAllInCloseQueue: () => CloseQueueOutcome;
  cancelCloseQueue: () => void;
  markExported: (paths: string[]) => void;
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

export const useEditorStore = create<EditorState>((set, get) => ({
  images: [],
  docStates: {},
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
  closeQueue: null,
  isExporting: false,
  toast: null,

  setImage: (info) =>
    set((state) => {
      const fitted = computeFitView(
        { width: info.width, height: info.height },
        state.viewportSize
      );
      const doc = createDefaultDocState();
      const sel = state.keepArea ? state.selection : null;
      return {
        images: [info],
        docStates: { [info.path]: { ...doc, selection: sel } },
        activeImageIndex: 0,
        image: info,
        rotation: 0,
        flipH: false,
        flipV: false,
        zoom: fitted.zoom,
        stagePos: fitted.stagePos,
        selection: sel,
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
      const nextDocs = { ...state.docStates };
      let targetIndex = -1;

      for (const info of infos) {
        const existingIdx = existingByPath.get(info.path);
        if (existingIdx !== undefined) {
          if (targetIndex === -1) targetIndex = existingIdx;
        } else {
          if (targetIndex === -1) targetIndex = nextImages.length;
          existingByPath.set(info.path, nextImages.length);
          nextImages.push(info);
          nextDocs[info.path] = createDefaultDocState();
        }
      }

      const active = nextImages[targetIndex];
      const activeDoc = nextDocs[active.path] ?? createDefaultDocState();
      const oriented = getOrientedSize(
        active.width,
        active.height,
        activeDoc.rotation
      );
      const fitted = computeFitView(oriented, state.viewportSize);

      return {
        images: nextImages,
        docStates: nextDocs,
        activeImageIndex: targetIndex,
        image: active,
        rotation: activeDoc.rotation,
        flipH: activeDoc.flipH,
        flipV: activeDoc.flipV,
        zoom: fitted.zoom,
        stagePos: fitted.stagePos,
        selection: state.keepArea ? state.selection : activeDoc.selection,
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
      const doc = state.docStates[active.path] ?? createDefaultDocState();
      const oriented = getOrientedSize(active.width, active.height, doc.rotation);
      const fitted = computeFitView(oriented, state.viewportSize);

      return {
        activeImageIndex: index,
        image: active,
        rotation: doc.rotation,
        flipH: doc.flipH,
        flipV: doc.flipV,
        zoom: fitted.zoom,
        stagePos: fitted.stagePos,
        selection: state.keepArea ? state.selection : doc.selection,
        trimPreviewBounds: null,
        spriteCount: null,
        outputName: active.stem,
      };
    }),

  reorderImages: (fromIndex, toIndex) =>
    set((state) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= state.images.length ||
        toIndex >= state.images.length
      ) {
        return state;
      }
      const activePath = state.image?.path;
      const nextImages = [...state.images];
      const [moved] = nextImages.splice(fromIndex, 1);
      nextImages.splice(toIndex, 0, moved);
      const nextActiveIndex = activePath
        ? nextImages.findIndex((i) => i.path === activePath)
        : state.activeImageIndex;

      return {
        images: nextImages,
        activeImageIndex: nextActiveIndex,
      };
    }),

  removeImageAt: (index) =>
    set((state) => {
      if (index < 0 || index >= state.images.length) return state;
      const removed = state.images[index];
      const nextImages = state.images.filter((_, i) => i !== index);
      const nextDocs = { ...state.docStates };
      delete nextDocs[removed.path];

      if (nextImages.length === 0) {
        return {
          images: [],
          docStates: {},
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
      const doc = nextDocs[active.path] ?? createDefaultDocState();
      const oriented = getOrientedSize(active.width, active.height, doc.rotation);
      const fitted = computeFitView(oriented, state.viewportSize);

      return {
        images: nextImages,
        docStates: nextDocs,
        activeImageIndex: Math.max(0, nextIndex),
        image: active,
        rotation: doc.rotation,
        flipH: doc.flipH,
        flipV: doc.flipV,
        zoom: fitted.zoom,
        stagePos: fitted.stagePos,
        selection: state.keepArea ? state.selection : doc.selection,
        trimPreviewBounds: null,
        spriteCount: null,
        outputName: active.stem,
      };
    }),

  requestCloseImage: (index) => {
    const state = get();
    const target = state.images[index];
    if (!target) return true;
    if (!isDocDirty(state.docStates[target.path])) {
      state.removeImageAt(index);
      return true;
    }
    state.selectImageIndex(index);
    set({
      closeQueue: {
        mode: "image",
        queue: [target.path],
        total: 1,
        processed: 0,
        awaitingExport: false,
      },
    });
    return false;
  },

  requestCloseApp: () => {
    const state = get();
    const dirtyPaths = getDirtyImagePaths(state.images, state.docStates);
    if (dirtyPaths.length === 0) {
      return true;
    }
    const firstIdx = state.images.findIndex((i) => i.path === dirtyPaths[0]);
    if (firstIdx >= 0) {
      state.selectImageIndex(firstIdx);
    }
    set({
      closeQueue: {
        mode: "app",
        queue: dirtyPaths,
        total: dirtyPaths.length,
        processed: 0,
        awaitingExport: false,
      },
    });
    return false;
  },

  beginExportForCloseQueue: () => {
    const state = get();
    const cq = state.closeQueue;
    if (!cq || cq.queue.length === 0) return;
    const targetPath = cq.queue[0];
    const idx = state.images.findIndex((i) => i.path === targetPath);
    if (idx >= 0) {
      state.selectImageIndex(idx);
    }
    set({
      closeQueue: { ...cq, awaitingExport: true },
      exportModalOpen: true,
      exportModalMode: "active",
    });
  },

  completeExportForCloseQueue: () => {
    const state = get();
    const cq = state.closeQueue;
    if (!cq || cq.queue.length === 0) return "done";

    const currentPath = cq.queue[0];
    const idx = state.images.findIndex((i) => i.path === currentPath);
    if (idx >= 0) {
      state.removeImageAt(idx);
    }

    const remaining = cq.queue.slice(1);
    if (remaining.length === 0) {
      set({ closeQueue: null });
      return cq.mode === "app" ? "close-app" : "done";
    }

    const afterRemove = get();
    const nextIdx = afterRemove.images.findIndex((i) => i.path === remaining[0]);
    if (nextIdx >= 0) {
      afterRemove.selectImageIndex(nextIdx);
    }
    set({
      closeQueue: {
        ...cq,
        queue: remaining,
        processed: cq.processed + 1,
        awaitingExport: false,
      },
    });
    return "continue";
  },

  discardCurrentInCloseQueue: () => {
    const state = get();
    const cq = state.closeQueue;
    if (!cq || cq.queue.length === 0) return "done";

    const currentPath = cq.queue[0];
    const idx = state.images.findIndex((i) => i.path === currentPath);
    if (idx >= 0) {
      state.removeImageAt(idx);
    }

    const remaining = cq.queue.slice(1);
    if (remaining.length === 0) {
      set({ closeQueue: null });
      return cq.mode === "app" ? "close-app" : "done";
    }

    const afterRemove = get();
    const nextIdx = afterRemove.images.findIndex((i) => i.path === remaining[0]);
    if (nextIdx >= 0) {
      afterRemove.selectImageIndex(nextIdx);
    }
    set({
      closeQueue: {
        ...cq,
        queue: remaining,
        processed: cq.processed + 1,
        awaitingExport: false,
      },
    });
    return "continue";
  },

  discardAllInCloseQueue: () => {
    const cq = get().closeQueue;
    set({ closeQueue: null, exportModalOpen: false });
    return cq?.mode === "app" ? "close-app" : "done";
  },

  cancelCloseQueue: () => set({ closeQueue: null }),

  markExported: (paths) =>
    set((state) => {
      if (paths.length === 0) return state;
      const nextDocs = { ...state.docStates };
      for (const path of paths) {
        const existing = nextDocs[path];
        if (existing) {
          nextDocs[path] = { ...existing, dirty: false };
        }
      }
      return { docStates: nextDocs };
    }),

  clearImage: () =>
    set({
      images: [],
      docStates: {},
      activeImageIndex: -1,
      image: null,
      rotation: 0,
      flipH: false,
      flipV: false,
      selection: null,
      trimPreviewBounds: null,
      spriteCount: null,
      cursorPos: null,
      closeQueue: null,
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
      const nextFlipH = state.flipV;
      const nextFlipV = state.flipH;
      const nextSize = getOrientedSize(
        state.image.width,
        state.image.height,
        nextRot
      );
      const nextSel = state.selection
        ? rotateRect90CW(state.selection, prevSize.width, prevSize.height)
        : null;
      const fitted = computeFitView(nextSize, state.viewportSize);
      const nextDocs = {
        ...state.docStates,
        [state.image.path]: {
          selection: nextSel,
          rotation: nextRot,
          flipH: nextFlipH,
          flipV: nextFlipV,
          dirty: true,
        },
      };
      return {
        docStates: nextDocs,
        rotation: nextRot,
        flipH: nextFlipH,
        flipV: nextFlipV,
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
      const nextFlipH = state.flipV;
      const nextFlipV = state.flipH;
      const nextSize = getOrientedSize(
        state.image.width,
        state.image.height,
        nextRot
      );
      const nextSel = state.selection
        ? rotateRect90CCW(state.selection, prevSize.width, prevSize.height)
        : null;
      const fitted = computeFitView(nextSize, state.viewportSize);
      const nextDocs = {
        ...state.docStates,
        [state.image.path]: {
          selection: nextSel,
          rotation: nextRot,
          flipH: nextFlipH,
          flipV: nextFlipV,
          dirty: true,
        },
      };
      return {
        docStates: nextDocs,
        rotation: nextRot,
        flipH: nextFlipH,
        flipV: nextFlipV,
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
      const nextFlipH = !state.flipH;
      const nextSel = state.selection
        ? flipRectHorizontal(state.selection, size.width)
        : null;
      const nextDocs = {
        ...state.docStates,
        [state.image.path]: {
          selection: nextSel,
          rotation: state.rotation,
          flipH: nextFlipH,
          flipV: state.flipV,
          dirty: true,
        },
      };
      return {
        docStates: nextDocs,
        flipH: nextFlipH,
        selection: nextSel,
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
      const nextFlipV = !state.flipV;
      const nextSel = state.selection
        ? flipRectVertical(state.selection, size.height)
        : null;
      const nextDocs = {
        ...state.docStates,
        [state.image.path]: {
          selection: nextSel,
          rotation: state.rotation,
          flipH: state.flipH,
          flipV: nextFlipV,
          dirty: true,
        },
      };
      return {
        docStates: nextDocs,
        flipV: nextFlipV,
        selection: nextSel,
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

  setSelection: (selection) =>
    set((state) => {
      if (!state.image) return { selection };
      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      const hasTransforms =
        existing.rotation !== 0 || existing.flipH || existing.flipV;
      const dirty = selection !== null ? true : hasTransforms;
      return {
        selection,
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            selection,
            dirty,
          },
        },
      };
    }),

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

  closeExportModal: () =>
    set((state) => ({
      exportModalOpen: false,
      closeQueue: state.closeQueue?.awaitingExport
        ? { ...state.closeQueue, awaitingExport: false }
        : state.closeQueue,
    })),

  setExporting: (isExporting) => set({ isExporting }),
  setToast: (toast) => set({ toast }),
}));
