import { create } from "zustand";
import {
  clampRectToBounds,
  computeCenteredZoom,
  computeFitView,
  getOrientedSize,
  Point,
  Rect,
  rotateCCW,
  rotateCW,
  Rotation,
  Size,
} from "../tools/rectangle/rectMath";
import {
  DEFAULT_SPRITE_SETTINGS,
  SpriteSettings,
} from "../tools/sprite/spriteMath";
import {
  flipSelectionAreaH,
  flipSelectionAreaV,
  makeRectArea,
  normalizeSelectionArea,
  PixelEditOp,
  rotateSelectionArea90CCW,
  rotateSelectionArea90CW,
  SelectionArea,
  SelectionCombineOp,
  transformPixelEdits90CCW,
  transformPixelEdits90CW,
  transformPixelEditsFlipH,
  transformPixelEditsFlipV,
} from "../tools/selection/selectionModel";

export interface ImageInfo {
  path: string;
  fileName: string;
  stem: string;
  width: number;
  height: number;
  format: string;
}

export interface DocSnapshot {
  areas: SelectionArea[];
  activeAreaIndex: number;
  pixelEdits: PixelEditOp[];
}

export interface ImageDocState {
  areas: SelectionArea[];
  activeAreaIndex: number;
  pixelEdits: PixelEditOp[];
  history: DocSnapshot[];
  historyIndex: number;
  rotation: Rotation;
  flipH: boolean;
  flipV: boolean;
  dirty: boolean;
}

export interface SavedArea {
  id: string;
  name: string;
  areas: SelectionArea[];
  sourceWidth: number;
  sourceHeight: number;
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

export interface WandSettings {
  tolerance: number;
  contiguous: boolean;
}

export interface WandPreviewOverlay {
  x: number;
  y: number;
  width: number;
  height: number;
  maskPngBase64: string;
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

export interface SizeMismatchPrompt {
  area: {
    areas: SelectionArea[];
    sourceWidth: number;
    sourceHeight: number;
  };
  mode: "single" | "batch";
  targetPaths: string[];
  resolvedItems: Array<{
    sourcePath: string;
    area: SelectionArea;
    areaIndex?: number;
  }>;
}

export type LastCropAction =
  | { kind: "rect"; areas: SelectionArea[] }
  | { kind: "sprite"; settings: SpriteSettings }
  | { kind: "trim"; settings: TrimSettings };

export type ActiveTool =
  | "rectangle"
  | "ellipse"
  | "lasso"
  | "wand"
  | "sprite"
  | "trim"
  | "hand";

export type LassoMode = "freehand" | "polygon";
export type ExportModalMode = "active" | "batch";
export type SelectionModifyModal = "expand" | "contract" | "feather" | null;

export function isAnyModalOpen(state: {
  exportModalOpen: boolean;
  savedAreasModalOpen: boolean;
  sizeMismatchPrompt: SizeMismatchPrompt | null;
  closeQueue: CloseQueueState | null;
  selectionModifyModal: SelectionModifyModal;
}): boolean {
  return (
    state.exportModalOpen ||
    state.savedAreasModalOpen ||
    state.sizeMismatchPrompt !== null ||
    state.closeQueue !== null ||
    state.selectionModifyModal !== null
  );
}

const MAX_HISTORY = 50;
const STORAGE_OUTPUT_DIR_KEY = "smart-cutter.outputDir";
const STORAGE_SAVE_JSON_KEY = "smart-cutter.trimSaveJson";
const STORAGE_SAVED_AREAS_KEY = "smart-cutter.savedAreas";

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

function isValidRectLike(r: unknown): r is Partial<SelectionArea> & Rect {
  if (!r || typeof r !== "object") return false;
  const obj = r as Record<string, unknown>;
  return (
    typeof obj.x === "number" &&
    typeof obj.y === "number" &&
    typeof obj.width === "number" &&
    typeof obj.height === "number" &&
    obj.width > 0 &&
    obj.height > 0
  );
}

export function parseSavedAreasJson(raw: string): SavedArea[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: SavedArea[] = [];

    for (const item of parsed) {
      if (
        !item ||
        typeof item !== "object" ||
        typeof item.id !== "string" ||
        typeof item.name !== "string" ||
        typeof item.sourceWidth !== "number" ||
        typeof item.sourceHeight !== "number"
      ) {
        continue;
      }

      const id = item.id as string;
      const name = item.name as string;
      const sourceWidth = item.sourceWidth as number;
      const sourceHeight = item.sourceHeight as number;

      if (Array.isArray(item.areas)) {
        const valid = item.areas.filter(isValidRectLike).map(normalizeSelectionArea);
        if (valid.length > 0) {
          result.push({ id, name, areas: valid, sourceWidth, sourceHeight });
        }
      } else if (isValidRectLike(item)) {
        result.push({
          id,
          name,
          areas: [normalizeSelectionArea(item)],
          sourceWidth,
          sourceHeight,
        });
      }
    }
    return result;
  } catch {
    return [];
  }
}

export function loadSavedAreasFromStorage(): SavedArea[] {
  try {
    const raw = localStorage.getItem(STORAGE_SAVED_AREAS_KEY);
    if (!raw) return [];
    return parseSavedAreasJson(raw);
  } catch {
    return [];
  }
}

function persistSavedAreas(areas: SavedArea[]): void {
  saveStoredString(STORAGE_SAVED_AREAS_KEY, JSON.stringify(areas));
}

function cloneSnapshot(
  areas: SelectionArea[],
  activeAreaIndex: number,
  pixelEdits: PixelEditOp[]
): DocSnapshot {
  return {
    areas: areas.map((a) => ({
      ...a,
      ops: a.ops.map((o) => ({
        op: o.op,
        shape:
          o.shape.kind === "polygon"
            ? { kind: "polygon", points: o.shape.points.map((p) => ({ ...p })) }
            : { ...o.shape },
      })),
    })),
    activeAreaIndex,
    pixelEdits: pixelEdits.map((e) => ({
      ...e,
      ops: e.ops.map((o) => ({
        op: o.op,
        shape:
          o.shape.kind === "polygon"
            ? { kind: "polygon", points: o.shape.points.map((p) => ({ ...p })) }
            : { ...o.shape },
      })),
    })),
  };
}

export function createDefaultDocState(): ImageDocState {
  const initial = cloneSnapshot([], -1, []);
  return {
    areas: [],
    activeAreaIndex: -1,
    pixelEdits: [],
    history: [initial],
    historyIndex: 0,
    rotation: 0,
    flipH: false,
    flipV: false,
    dirty: false,
  };
}

function pushDocSnapshot(
  doc: ImageDocState,
  areas: SelectionArea[],
  activeAreaIndex: number,
  pixelEdits: PixelEditOp[]
): { history: DocSnapshot[]; historyIndex: number } {
  const truncated = doc.history.slice(0, doc.historyIndex + 1);
  const next = [...truncated, cloneSnapshot(areas, activeAreaIndex, pixelEdits)];
  if (next.length > MAX_HISTORY) {
    next.shift();
  }
  return { history: next, historyIndex: next.length - 1 };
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
  selectionMode: SelectionCombineOp;
  selectionModifyModal: SelectionModifyModal;
  lassoMode: LassoMode;
  wand: WandSettings;
  wandLoading: boolean;
  selectionFeather: number;
  rotation: Rotation;
  flipH: boolean;
  flipV: boolean;
  zoom: number;
  stagePos: Point;
  viewportSize: Size;
  areas: SelectionArea[];
  activeAreaIndex: number;
  selection: SelectionArea | null;
  pixelEdits: PixelEditOp[];
  canUndo: boolean;
  canRedo: boolean;
  keepArea: boolean;
  savedAreas: SavedArea[];
  savedAreasModalOpen: boolean;
  sizeMismatchPrompt: SizeMismatchPrompt | null;
  lastCropAction: LastCropAction | null;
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
  setSelectionMode: (mode: SelectionCombineOp) => void;
  setSelectionModifyModal: (modal: SelectionModifyModal) => void;
  setLassoMode: (mode: LassoMode) => void;
  updateWand: (patch: Partial<WandSettings>) => void;
  setWandLoading: (loading: boolean) => void;
  setSelectionFeather: (feather: number) => void;
  adjustActiveSelectionExpand: (delta: number) => void;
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
  setSelection: (rectOrArea: (Partial<SelectionArea> & Rect) | null, recordHistory?: boolean) => void;
  setAreas: (areas: Array<Partial<SelectionArea> & Rect>, activeIndex?: number, recordHistory?: boolean) => void;
  commitHistorySnapshot: () => void;
  addCropArea: () => void;
  selectCropArea: (index: number) => void;
  removeActiveCropArea: () => void;
  invertActiveSelection: () => void;
  eraseActiveSelection: () => void;
  keepOnlyActiveSelection: () => void;
  undo: () => void;
  redo: () => void;
  setKeepArea: (keep: boolean) => void;
  saveCurrentAreaToLibrary: (name: string) => SavedArea | null;
  renameSavedArea: (id: string, name: string) => void;
  deleteSavedArea: (id: string) => void;
  setSavedAreasModalOpen: (open: boolean) => void;
  setSizeMismatchPrompt: (prompt: SizeMismatchPrompt | null) => void;
  setLastCropAction: (action: LastCropAction | null) => void;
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
  selectionMode: "replace",
  selectionModifyModal: null,
  lassoMode: "freehand",
  wand: { tolerance: 24, contiguous: true },
  wandLoading: false,
  selectionFeather: 0,
  rotation: 0,
  flipH: false,
  flipV: false,
  zoom: 1,
  stagePos: { x: 0, y: 0 },
  viewportSize: { width: 800, height: 600 },
  areas: [],
  activeAreaIndex: -1,
  selection: null,
  pixelEdits: [],
  canUndo: false,
  canRedo: false,
  keepArea: false,
  savedAreas: loadSavedAreasFromStorage(),
  savedAreasModalOpen: false,
  sizeMismatchPrompt: null,
  lastCropAction: null,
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
      const nextAreas = state.keepArea ? state.areas : [];
      const nextAreaIdx = state.keepArea ? state.activeAreaIndex : -1;
      const nextSel = nextAreaIdx >= 0 ? nextAreas[nextAreaIdx] ?? null : null;
      const baseDoc = createDefaultDocState();
      const doc: ImageDocState = {
        ...baseDoc,
        areas: nextAreas,
        activeAreaIndex: nextAreaIdx,
        history: [cloneSnapshot(nextAreas, nextAreaIdx, [])],
        historyIndex: 0,
      };
      return {
        images: [info],
        docStates: { [info.path]: doc },
        activeImageIndex: 0,
        image: info,
        rotation: 0,
        flipH: false,
        flipV: false,
        zoom: fitted.zoom,
        stagePos: fitted.stagePos,
        areas: nextAreas,
        activeAreaIndex: nextAreaIdx,
        selection: nextSel,
        pixelEdits: [],
        canUndo: false,
        canRedo: false,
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
      const nextAreas = state.keepArea ? state.areas : activeDoc.areas;
      const nextAreaIdx = state.keepArea
        ? state.activeAreaIndex
        : activeDoc.activeAreaIndex;
      const nextSel = nextAreaIdx >= 0 ? nextAreas[nextAreaIdx] ?? null : null;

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
        areas: nextAreas,
        activeAreaIndex: nextAreaIdx,
        selection: nextSel,
        pixelEdits: activeDoc.pixelEdits,
        canUndo: activeDoc.historyIndex > 0,
        canRedo: activeDoc.historyIndex < activeDoc.history.length - 1,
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
      const nextAreas = state.keepArea ? state.areas : doc.areas;
      const nextAreaIdx = state.keepArea
        ? state.activeAreaIndex
        : doc.activeAreaIndex;
      const nextSel = nextAreaIdx >= 0 ? nextAreas[nextAreaIdx] ?? null : null;

      return {
        activeImageIndex: index,
        image: active,
        rotation: doc.rotation,
        flipH: doc.flipH,
        flipV: doc.flipV,
        zoom: fitted.zoom,
        stagePos: fitted.stagePos,
        areas: nextAreas,
        activeAreaIndex: nextAreaIdx,
        selection: nextSel,
        pixelEdits: doc.pixelEdits,
        canUndo: doc.historyIndex > 0,
        canRedo: doc.historyIndex < doc.history.length - 1,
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
          areas: state.keepArea ? state.areas : [],
          activeAreaIndex: state.keepArea ? state.activeAreaIndex : -1,
          selection: state.keepArea ? state.selection : null,
          pixelEdits: [],
          canUndo: false,
          canRedo: false,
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
      const nextAreas = state.keepArea ? state.areas : doc.areas;
      const nextAreaIdx = state.keepArea
        ? state.activeAreaIndex
        : doc.activeAreaIndex;
      const nextSel = nextAreaIdx >= 0 ? nextAreas[nextAreaIdx] ?? null : null;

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
        areas: nextAreas,
        activeAreaIndex: nextAreaIdx,
        selection: nextSel,
        pixelEdits: doc.pixelEdits,
        canUndo: doc.historyIndex > 0,
        canRedo: doc.historyIndex < doc.history.length - 1,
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
      areas: [],
      activeAreaIndex: -1,
      selection: null,
      pixelEdits: [],
      canUndo: false,
      canRedo: false,
      trimPreviewBounds: null,
      spriteCount: null,
      cursorPos: null,
      closeQueue: null,
      toast: null,
    }),

  setActiveTool: (activeTool) => set({ activeTool }),
  setSelectionMode: (selectionMode) => set({ selectionMode }),
  setSelectionModifyModal: (selectionModifyModal) => set({ selectionModifyModal }),
  setLassoMode: (lassoMode) => set({ lassoMode }),
  updateWand: (patch) =>
    set((state) => {
      const nextWand = { ...state.wand, ...patch };
      // Live-update the last wand op in the active selection if present
      if (
        state.selection &&
        state.activeAreaIndex >= 0 &&
        state.selection.ops.length > 0
      ) {
        const lastIdx = state.selection.ops.length - 1;
        const lastOp = state.selection.ops[lastIdx];
        if (lastOp.shape.kind === "wand") {
          const updatedOps = state.selection.ops.map((item, i) =>
            i === lastIdx && item.shape.kind === "wand"
              ? {
                  ...item,
                  shape: {
                    ...item.shape,
                    tolerance: nextWand.tolerance,
                    contiguous: nextWand.contiguous,
                  },
                }
              : item
          );
          const updatedArea = { ...state.selection, ops: updatedOps };
          const nextAreas = state.areas.map((a, i) =>
            i === state.activeAreaIndex ? updatedArea : a
          );
          const nextDocs = state.image
            ? {
                ...state.docStates,
                [state.image.path]: {
                  ...(state.docStates[state.image.path] ?? createDefaultDocState()),
                  areas: nextAreas,
                  dirty: true,
                },
              }
            : state.docStates;
          return {
            wand: nextWand,
            areas: nextAreas,
            selection: updatedArea,
            docStates: nextDocs,
          };
        }
      }
      return { wand: nextWand };
    }),
  setWandLoading: (wandLoading) => set({ wandLoading }),

  setSelectionFeather: (feather) =>
    set((state) => {
      const clamped = Math.max(0, Math.min(100, Math.round(feather)));
      if (!state.selection || state.activeAreaIndex < 0) {
        return { selectionFeather: clamped };
      }
      const nextAreas = state.areas.map((a, i) =>
        i === state.activeAreaIndex ? { ...a, feather: clamped } : a
      );
      const nextSel = nextAreas[state.activeAreaIndex];
      if (!state.image) {
        return {
          selectionFeather: clamped,
          areas: nextAreas,
          selection: nextSel,
        };
      }
      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      const histUpdate = pushDocSnapshot(
        existing,
        nextAreas,
        state.activeAreaIndex,
        existing.pixelEdits
      );
      return {
        selectionFeather: clamped,
        areas: nextAreas,
        selection: nextSel,
        canUndo: histUpdate.historyIndex > 0,
        canRedo: histUpdate.historyIndex < histUpdate.history.length - 1,
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            areas: nextAreas,
            history: histUpdate.history,
            historyIndex: histUpdate.historyIndex,
            dirty: true,
          },
        },
      };
    }),

  adjustActiveSelectionExpand: (delta) =>
    set((state) => {
      if (!state.image || !state.selection || state.activeAreaIndex < 0) return state;
      const nextExpand = Math.max(
        -100,
        Math.min(100, (state.selection.expand ?? 0) + Math.round(delta))
      );
      const nextAreas = state.areas.map((a, i) =>
        i === state.activeAreaIndex ? { ...a, expand: nextExpand } : a
      );
      const nextSel = nextAreas[state.activeAreaIndex];
      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      const histUpdate = pushDocSnapshot(
        existing,
        nextAreas,
        state.activeAreaIndex,
        existing.pixelEdits
      );
      return {
        areas: nextAreas,
        selection: nextSel,
        canUndo: histUpdate.historyIndex > 0,
        canRedo: histUpdate.historyIndex < histUpdate.history.length - 1,
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            areas: nextAreas,
            history: histUpdate.history,
            historyIndex: histUpdate.historyIndex,
            dirty: true,
          },
        },
      };
    }),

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
      const nextAreas = state.areas.map((r) =>
        rotateSelectionArea90CW(r, prevSize.width, prevSize.height)
      );
      const nextEdits = transformPixelEdits90CW(
        state.pixelEdits,
        prevSize.width,
        prevSize.height
      );
      const nextSel =
        state.activeAreaIndex >= 0 ? nextAreas[state.activeAreaIndex] ?? null : null;
      const fitted = computeFitView(nextSize, state.viewportSize);
      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      return {
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            areas: nextAreas,
            activeAreaIndex: state.activeAreaIndex,
            pixelEdits: nextEdits,
            rotation: nextRot,
            flipH: nextFlipH,
            flipV: nextFlipV,
            dirty: true,
          },
        },
        rotation: nextRot,
        flipH: nextFlipH,
        flipV: nextFlipV,
        areas: nextAreas,
        selection: nextSel,
        pixelEdits: nextEdits,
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
      const nextAreas = state.areas.map((r) =>
        rotateSelectionArea90CCW(r, prevSize.width, prevSize.height)
      );
      const nextEdits = transformPixelEdits90CCW(
        state.pixelEdits,
        prevSize.width,
        prevSize.height
      );
      const nextSel =
        state.activeAreaIndex >= 0 ? nextAreas[state.activeAreaIndex] ?? null : null;
      const fitted = computeFitView(nextSize, state.viewportSize);
      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      return {
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            areas: nextAreas,
            activeAreaIndex: state.activeAreaIndex,
            pixelEdits: nextEdits,
            rotation: nextRot,
            flipH: nextFlipH,
            flipV: nextFlipV,
            dirty: true,
          },
        },
        rotation: nextRot,
        flipH: nextFlipH,
        flipV: nextFlipV,
        areas: nextAreas,
        selection: nextSel,
        pixelEdits: nextEdits,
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
      const nextAreas = state.areas.map((r) => flipSelectionAreaH(r, size.width));
      const nextEdits = transformPixelEditsFlipH(state.pixelEdits, size.width);
      const nextSel =
        state.activeAreaIndex >= 0 ? nextAreas[state.activeAreaIndex] ?? null : null;
      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      return {
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            areas: nextAreas,
            activeAreaIndex: state.activeAreaIndex,
            pixelEdits: nextEdits,
            rotation: state.rotation,
            flipH: nextFlipH,
            flipV: state.flipV,
            dirty: true,
          },
        },
        flipH: nextFlipH,
        areas: nextAreas,
        selection: nextSel,
        pixelEdits: nextEdits,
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
      const nextAreas = state.areas.map((r) => flipSelectionAreaV(r, size.height));
      const nextEdits = transformPixelEditsFlipV(state.pixelEdits, size.height);
      const nextSel =
        state.activeAreaIndex >= 0 ? nextAreas[state.activeAreaIndex] ?? null : null;
      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      return {
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            areas: nextAreas,
            activeAreaIndex: state.activeAreaIndex,
            pixelEdits: nextEdits,
            rotation: state.rotation,
            flipH: state.flipH,
            flipV: nextFlipV,
            dirty: true,
          },
        },
        flipV: nextFlipV,
        areas: nextAreas,
        selection: nextSel,
        pixelEdits: nextEdits,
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

  setSelection: (rectOrArea, recordHistory = false) =>
    set((state) => {
      const normalized =
        rectOrArea === null ? null : normalizeSelectionArea(rectOrArea);
      let nextAreas: SelectionArea[];
      let nextIdx: number;

      if (normalized === null) {
        nextAreas = [];
        nextIdx = -1;
      } else if (state.areas.length === 0 || state.activeAreaIndex < 0) {
        nextAreas = [normalized];
        nextIdx = 0;
      } else {
        nextAreas = state.areas.map((a, i) =>
          i === state.activeAreaIndex ? normalized : a
        );
        nextIdx = state.activeAreaIndex;
      }

      if (!state.image) {
        return {
          areas: nextAreas,
          activeAreaIndex: nextIdx,
          selection: normalized,
        };
      }

      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      const hasEdits =
        existing.rotation !== 0 ||
        existing.flipH ||
        existing.flipV ||
        existing.pixelEdits.length > 0;
      const dirty = nextAreas.length > 0 ? true : hasEdits;

      const histUpdate = recordHistory
        ? pushDocSnapshot(existing, nextAreas, nextIdx, existing.pixelEdits)
        : { history: existing.history, historyIndex: existing.historyIndex };

      return {
        areas: nextAreas,
        activeAreaIndex: nextIdx,
        selection: normalized,
        canUndo: histUpdate.historyIndex > 0,
        canRedo: histUpdate.historyIndex < histUpdate.history.length - 1,
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            areas: nextAreas,
            activeAreaIndex: nextIdx,
            history: histUpdate.history,
            historyIndex: histUpdate.historyIndex,
            dirty,
          },
        },
      };
    }),

  setAreas: (rawAreas, activeIndex, recordHistory = true) =>
    set((state) => {
      const areas = rawAreas.map(normalizeSelectionArea);
      const nextIdx =
        areas.length === 0
          ? -1
          : activeIndex !== undefined
            ? Math.max(0, Math.min(activeIndex, areas.length - 1))
            : 0;
      const nextSel = nextIdx >= 0 ? areas[nextIdx] : null;
      if (!state.image) {
        return { areas, activeAreaIndex: nextIdx, selection: nextSel };
      }
      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      const hasEdits =
        existing.rotation !== 0 ||
        existing.flipH ||
        existing.flipV ||
        existing.pixelEdits.length > 0;
      const histUpdate = recordHistory
        ? pushDocSnapshot(existing, areas, nextIdx, existing.pixelEdits)
        : { history: existing.history, historyIndex: existing.historyIndex };

      return {
        areas,
        activeAreaIndex: nextIdx,
        selection: nextSel,
        canUndo: histUpdate.historyIndex > 0,
        canRedo: histUpdate.historyIndex < histUpdate.history.length - 1,
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            areas,
            activeAreaIndex: nextIdx,
            history: histUpdate.history,
            historyIndex: histUpdate.historyIndex,
            dirty: areas.length > 0 ? true : hasEdits,
          },
        },
      };
    }),

  commitHistorySnapshot: () =>
    set((state) => {
      if (!state.image) return state;
      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      const histUpdate = pushDocSnapshot(
        existing,
        state.areas,
        state.activeAreaIndex,
        state.pixelEdits
      );
      return {
        canUndo: histUpdate.historyIndex > 0,
        canRedo: histUpdate.historyIndex < histUpdate.history.length - 1,
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            history: histUpdate.history,
            historyIndex: histUpdate.historyIndex,
          },
        },
      };
    }),

  addCropArea: () =>
    set((state) => {
      if (!state.image) return state;
      const size = getOrientedSize(
        state.image.width,
        state.image.height,
        state.rotation
      );
      const base = state.selection;
      const rawRect: Rect = base
        ? {
            x: base.x + 24,
            y: base.y + 24,
            width: base.width,
            height: base.height,
          }
        : {
            x: Math.round(size.width * 0.25),
            y: Math.round(size.height * 0.25),
            width: Math.max(1, Math.round(size.width * 0.5)),
            height: Math.max(1, Math.round(size.height * 0.5)),
          };
      const clamped = clampRectToBounds(rawRect, size);
      const newArea = makeRectArea(clamped, state.selectionFeather);
      const nextAreas = [...state.areas, newArea];
      const nextIdx = nextAreas.length - 1;
      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      const histUpdate = pushDocSnapshot(
        existing,
        nextAreas,
        nextIdx,
        existing.pixelEdits
      );
      return {
        areas: nextAreas,
        activeAreaIndex: nextIdx,
        selection: newArea,
        canUndo: histUpdate.historyIndex > 0,
        canRedo: histUpdate.historyIndex < histUpdate.history.length - 1,
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            areas: nextAreas,
            activeAreaIndex: nextIdx,
            history: histUpdate.history,
            historyIndex: histUpdate.historyIndex,
            dirty: true,
          },
        },
      };
    }),

  selectCropArea: (index) =>
    set((state) => {
      if (index < 0 || index >= state.areas.length) return state;
      const sel = state.areas[index];
      const nextDocs = state.image
        ? {
            ...state.docStates,
            [state.image.path]: {
              ...(state.docStates[state.image.path] ?? createDefaultDocState()),
              activeAreaIndex: index,
            },
          }
        : state.docStates;
      return {
        activeAreaIndex: index,
        selection: sel,
        selectionFeather: sel.feather,
        docStates: nextDocs,
      };
    }),

  removeActiveCropArea: () =>
    set((state) => {
      if (state.areas.length === 0 || state.activeAreaIndex < 0) return state;
      const nextAreas = state.areas.filter((_, i) => i !== state.activeAreaIndex);
      const nextIdx =
        nextAreas.length === 0
          ? -1
          : Math.min(state.activeAreaIndex, nextAreas.length - 1);
      const nextSel = nextIdx >= 0 ? nextAreas[nextIdx] : null;
      if (!state.image) {
        return { areas: nextAreas, activeAreaIndex: nextIdx, selection: nextSel };
      }
      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      const hasEdits =
        existing.rotation !== 0 ||
        existing.flipH ||
        existing.flipV ||
        existing.pixelEdits.length > 0;
      const histUpdate = pushDocSnapshot(
        existing,
        nextAreas,
        nextIdx,
        existing.pixelEdits
      );
      return {
        areas: nextAreas,
        activeAreaIndex: nextIdx,
        selection: nextSel,
        canUndo: histUpdate.historyIndex > 0,
        canRedo: histUpdate.historyIndex < histUpdate.history.length - 1,
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            areas: nextAreas,
            activeAreaIndex: nextIdx,
            history: histUpdate.history,
            historyIndex: histUpdate.historyIndex,
            dirty: nextAreas.length > 0 ? true : hasEdits,
          },
        },
      };
    }),

  invertActiveSelection: () =>
    set((state) => {
      if (!state.image || !state.selection || state.activeAreaIndex < 0) return state;
      const nextAreas = state.areas.map((a, i) =>
        i === state.activeAreaIndex ? { ...a, inverted: !a.inverted } : a
      );
      const nextSel = nextAreas[state.activeAreaIndex];
      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      const histUpdate = pushDocSnapshot(
        existing,
        nextAreas,
        state.activeAreaIndex,
        existing.pixelEdits
      );
      return {
        areas: nextAreas,
        selection: nextSel,
        canUndo: histUpdate.historyIndex > 0,
        canRedo: histUpdate.historyIndex < histUpdate.history.length - 1,
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            areas: nextAreas,
            history: histUpdate.history,
            historyIndex: histUpdate.historyIndex,
            dirty: true,
          },
        },
      };
    }),

  eraseActiveSelection: () =>
    set((state) => {
      if (!state.image || !state.selection) return state;
      const edit: PixelEditOp = {
        mode: "erase",
        ops: state.selection.ops.map((o) => ({
          op: o.op,
          shape:
            o.shape.kind === "polygon"
              ? { kind: "polygon", points: o.shape.points.map((p) => ({ ...p })) }
              : { ...o.shape },
        })),
        inverted: state.selection.inverted,
        expand: state.selection.expand,
        feather: state.selection.feather,
      };
      const nextEdits = [...state.pixelEdits, edit];
      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      const histUpdate = pushDocSnapshot(
        existing,
        state.areas,
        state.activeAreaIndex,
        nextEdits
      );
      return {
        pixelEdits: nextEdits,
        canUndo: histUpdate.historyIndex > 0,
        canRedo: histUpdate.historyIndex < histUpdate.history.length - 1,
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            pixelEdits: nextEdits,
            history: histUpdate.history,
            historyIndex: histUpdate.historyIndex,
            dirty: true,
          },
        },
      };
    }),

  keepOnlyActiveSelection: () =>
    set((state) => {
      if (!state.image || !state.selection) return state;
      const edit: PixelEditOp = {
        mode: "keepOnly",
        ops: state.selection.ops.map((o) => ({
          op: o.op,
          shape:
            o.shape.kind === "polygon"
              ? { kind: "polygon", points: o.shape.points.map((p) => ({ ...p })) }
              : { ...o.shape },
        })),
        inverted: state.selection.inverted,
        expand: state.selection.expand,
        feather: state.selection.feather,
      };
      const nextEdits = [...state.pixelEdits, edit];
      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      const histUpdate = pushDocSnapshot(
        existing,
        state.areas,
        state.activeAreaIndex,
        nextEdits
      );
      return {
        pixelEdits: nextEdits,
        canUndo: histUpdate.historyIndex > 0,
        canRedo: histUpdate.historyIndex < histUpdate.history.length - 1,
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            pixelEdits: nextEdits,
            history: histUpdate.history,
            historyIndex: histUpdate.historyIndex,
            dirty: true,
          },
        },
      };
    }),

  undo: () =>
    set((state) => {
      if (!state.image) return state;
      const existing = state.docStates[state.image.path];
      if (!existing || existing.historyIndex <= 0) return state;
      const nextIndex = existing.historyIndex - 1;
      const snap = existing.history[nextIndex];
      const restored = cloneSnapshot(
        snap.areas,
        snap.activeAreaIndex,
        snap.pixelEdits
      );
      const nextSel =
        restored.activeAreaIndex >= 0
          ? restored.areas[restored.activeAreaIndex] ?? null
          : null;
      const stillDirty =
        nextIndex > 0 ||
        existing.rotation !== 0 ||
        existing.flipH ||
        existing.flipV;
      return {
        areas: restored.areas,
        activeAreaIndex: restored.activeAreaIndex,
        selection: nextSel,
        pixelEdits: restored.pixelEdits,
        canUndo: nextIndex > 0,
        canRedo: nextIndex < existing.history.length - 1,
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            areas: restored.areas,
            activeAreaIndex: restored.activeAreaIndex,
            pixelEdits: restored.pixelEdits,
            historyIndex: nextIndex,
            dirty: stillDirty,
          },
        },
      };
    }),

  redo: () =>
    set((state) => {
      if (!state.image) return state;
      const existing = state.docStates[state.image.path];
      if (!existing || existing.historyIndex >= existing.history.length - 1) {
        return state;
      }
      const nextIndex = existing.historyIndex + 1;
      const snap = existing.history[nextIndex];
      const restored = cloneSnapshot(
        snap.areas,
        snap.activeAreaIndex,
        snap.pixelEdits
      );
      const nextSel =
        restored.activeAreaIndex >= 0
          ? restored.areas[restored.activeAreaIndex] ?? null
          : null;
      const stillDirty =
        nextIndex > 0 ||
        existing.rotation !== 0 ||
        existing.flipH ||
        existing.flipV;
      return {
        areas: restored.areas,
        activeAreaIndex: restored.activeAreaIndex,
        selection: nextSel,
        pixelEdits: restored.pixelEdits,
        canUndo: nextIndex > 0,
        canRedo: nextIndex < existing.history.length - 1,
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            areas: restored.areas,
            activeAreaIndex: restored.activeAreaIndex,
            pixelEdits: restored.pixelEdits,
            historyIndex: nextIndex,
            dirty: stillDirty,
          },
        },
      };
    }),

  setKeepArea: (keepArea) => set({ keepArea }),

  saveCurrentAreaToLibrary: (name) => {
    const state = get();
    if (!state.image || state.areas.length === 0) return null;
    const oriented = getOrientedSize(
      state.image.width,
      state.image.height,
      state.rotation
    );
    const trimmedName = name.trim() || `Área ${state.savedAreas.length + 1}`;
    const entry: SavedArea = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: trimmedName,
      areas: cloneSnapshot(state.areas, state.activeAreaIndex, []).areas,
      sourceWidth: oriented.width,
      sourceHeight: oriented.height,
    };
    const next = [...state.savedAreas, entry];
    persistSavedAreas(next);
    set({ savedAreas: next });
    return entry;
  },

  renameSavedArea: (id, name) =>
    set((state) => {
      const trimmed = name.trim();
      if (!trimmed) return state;
      const next = state.savedAreas.map((a) =>
        a.id === id ? { ...a, name: trimmed } : a
      );
      persistSavedAreas(next);
      return { savedAreas: next };
    }),

  deleteSavedArea: (id) =>
    set((state) => {
      const next = state.savedAreas.filter((a) => a.id !== id);
      persistSavedAreas(next);
      return { savedAreas: next };
    }),

  setSavedAreasModalOpen: (savedAreasModalOpen) => set({ savedAreasModalOpen }),
  setSizeMismatchPrompt: (sizeMismatchPrompt) => set({ sizeMismatchPrompt }),
  setLastCropAction: (lastCropAction) => set({ lastCropAction }),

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
