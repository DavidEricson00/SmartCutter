import { create } from "zustand";
import {
  clampRectToBounds,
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
import {
  clampThumbStripHeight,
  clampToolRailWidth,
  DEFAULT_THUMB_STRIP_HEIGHT,
  DEFAULT_TOOL_RAIL_WIDTH,
  loadLayoutSizes,
  persistThumbStripHeight,
  persistToolRailWidth,
} from "./layoutSizes";
import {
  AppPreferences,
  DEFAULT_PREFERENCES,
  loadPreferences,
  persistPreferences,
  sanitizePreferences,
} from "./preferences";

export interface ImageInfo {
  path: string;
  fileName: string;
  stem: string;
  width: number;
  height: number;
  format: string;
}

export interface DocSnapshot {
  areas: Rect[];
  activeAreaIndex: number;
}

export interface ImageDocState {
  areas: Rect[];
  activeAreaIndex: number;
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
  areas: Rect[];
  sourceWidth: number;
  sourceHeight: number;
}

export interface SavedAreasParseReport {
  areas: SavedArea[];
  ignoredCount: number;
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

export interface ExportProgress {
  current: number;
  total: number;
  exported: number;
  cancelling?: boolean;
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
    areas: Rect[];
    sourceWidth: number;
    sourceHeight: number;
  };
  mode: "single" | "batch";
  targetPaths: string[];
  resolvedItems: Array<{
    sourcePath: string;
    area: Rect;
    areaIndex?: number;
  }>;
}

export type LastCropAction =
  | { kind: "rect"; areas: Rect[] }
  | { kind: "sprite"; settings: SpriteSettings }
  | { kind: "trim"; settings: TrimSettings };

export type ActiveTool = "rectangle" | "sprite" | "trim" | "hand";
export type ExportModalMode = "active" | "batch";

export function isAnyModalOpen(state: {
  exportModalOpen: boolean;
  savedAreasModalOpen: boolean;
  preferencesModalOpen?: boolean;
  shortcutsModalOpen?: boolean;
  sizeMismatchPrompt: SizeMismatchPrompt | null;
  closeQueue: CloseQueueState | null;
}): boolean {
  return (
    state.exportModalOpen ||
    state.savedAreasModalOpen ||
    Boolean(state.preferencesModalOpen) ||
    Boolean(state.shortcutsModalOpen) ||
    state.sizeMismatchPrompt !== null ||
    state.closeQueue !== null
  );
}

const MAX_HISTORY = 50;
const STORAGE_OUTPUT_DIR_KEY = "smart-cutter.outputDir";
const STORAGE_SAVE_JSON_KEY = "smart-cutter.trimSaveJson";
const STORAGE_SAVED_AREAS_KEY = "smart-cutter.savedAreas";
const STORAGE_PIXEL_ART_KEY = "smart-cutter.pixelArtMode";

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

function isValidRectLike(r: unknown): r is Record<string, unknown> & Rect {
  if (!r || typeof r !== "object") return false;
  const obj = r as Record<string, unknown>;
  return (
    typeof obj.x === "number" &&
    typeof obj.y === "number" &&
    typeof obj.width === "number" &&
    typeof obj.height === "number" &&
    Number.isFinite(obj.x) &&
    Number.isFinite(obj.y) &&
    Number.isFinite(obj.width) &&
    Number.isFinite(obj.height) &&
    obj.width > 0 &&
    obj.height > 0
  );
}

function isSupportedPlainRect(obj: Record<string, unknown>): boolean {
  if (obj.inverted === true) return false;
  if (typeof obj.expand === "number" && obj.expand !== 0) return false;
  if (typeof obj.feather === "number" && obj.feather > 0) return false;
  if (Array.isArray(obj.ops) && obj.ops.length > 0) {
    if (obj.ops.length > 1) return false;
    const first = obj.ops[0] as Record<string, unknown> | null;
    if (!first || typeof first !== "object") return false;
    const op = typeof first.op === "string" ? first.op : "replace";
    const shape = first.shape as Record<string, unknown> | null;
    const kind = shape && typeof shape.kind === "string" ? shape.kind : "";
    return op === "replace" && kind === "rect";
  }
  return true;
}

function toPlainRect(r: Rect): Rect {
  return {
    x: Math.round(r.x),
    y: Math.round(r.y),
    width: Math.max(1, Math.round(r.width)),
    height: Math.max(1, Math.round(r.height)),
  };
}

export function parseSavedAreasWithReport(raw: string): SavedAreasParseReport {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { areas: [], ignoredCount: 0 };
    const result: SavedArea[] = [];
    let ignoredCount = 0;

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
        const valid: Rect[] = [];
        for (const sub of item.areas) {
          if (!isValidRectLike(sub)) continue;
          if (!isSupportedPlainRect(sub)) {
            ignoredCount += 1;
            continue;
          }
          valid.push(toPlainRect(sub));
        }
        if (valid.length > 0) {
          result.push({ id, name, areas: valid, sourceWidth, sourceHeight });
        }
      } else if (isValidRectLike(item)) {
        if (!isSupportedPlainRect(item)) {
          ignoredCount += 1;
          continue;
        }
        result.push({
          id,
          name,
          areas: [toPlainRect(item)],
          sourceWidth,
          sourceHeight,
        });
      }
    }
    return { areas: result, ignoredCount };
  } catch {
    return { areas: [], ignoredCount: 0 };
  }
}

export function parseSavedAreasJson(raw: string): SavedArea[] {
  return parseSavedAreasWithReport(raw).areas;
}

export function loadSavedAreasFromStorage(): SavedAreasParseReport {
  try {
    const raw = localStorage.getItem(STORAGE_SAVED_AREAS_KEY);
    if (!raw) return { areas: [], ignoredCount: 0 };
    return parseSavedAreasWithReport(raw);
  } catch {
    return { areas: [], ignoredCount: 0 };
  }
}

function persistSavedAreas(areas: SavedArea[]): void {
  saveStoredString(STORAGE_SAVED_AREAS_KEY, JSON.stringify(areas));
}

function cloneSnapshot(areas: Rect[], activeAreaIndex: number): DocSnapshot {
  return {
    areas: areas.map((a) => ({ ...a })),
    activeAreaIndex,
  };
}

export function createDefaultDocState(): ImageDocState {
  const initial = cloneSnapshot([], -1);
  return {
    areas: [],
    activeAreaIndex: -1,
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
  areas: Rect[],
  activeAreaIndex: number
): { history: DocSnapshot[]; historyIndex: number } {
  const truncated = doc.history.slice(0, doc.historyIndex + 1);
  const next = [...truncated, cloneSnapshot(areas, activeAreaIndex)];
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

const INITIAL_SAVED_AREAS = loadSavedAreasFromStorage();
const INITIAL_LAYOUT = loadLayoutSizes();
const INITIAL_PREFERENCES = loadPreferences();
const INITIAL_TOAST: ToastMessage | null =
  INITIAL_SAVED_AREAS.ignoredCount > 0
    ? {
        kind: "warning",
        title: "Áreas salvas incompatíveis foram ignoradas",
        detail: `${INITIAL_SAVED_AREAS.ignoredCount} área(s) com formas removidas não foram carregadas.`,
      }
    : null;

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
  toolRailWidth: number;
  thumbStripHeight: number;
  areas: Rect[];
  activeAreaIndex: number;
  selection: Rect | null;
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
  preferences: AppPreferences;
  preferencesModalOpen: boolean;
  shortcutsModalOpen: boolean;
  pixelArtMode: boolean;
  closeQueue: CloseQueueState | null;
  isExporting: boolean;
  exportProgress: ExportProgress | null;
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
  setToolRailWidth: (width: number, maxAllowed?: number) => void;
  setThumbStripHeight: (height: number, maxAllowed?: number) => void;
  resetLayout: () => void;
  setZoomAndPos: (zoom: number, stagePos: Point) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  zoomTo100: () => void;
  fitToScreen: () => void;
  setSelection: (rect: Rect | null, recordHistory?: boolean) => void;
  setAreas: (areas: Rect[], activeIndex?: number, recordHistory?: boolean) => void;
  commitHistorySnapshot: () => void;
  addCropArea: () => void;
  selectCropArea: (index: number) => void;
  removeActiveCropArea: () => void;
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
  setPreferences: (patch: Partial<AppPreferences>) => void;
  resetPreferences: () => void;
  setPreferencesModalOpen: (open: boolean) => void;
  setShortcutsModalOpen: (open: boolean) => void;
  setPixelArtMode: (enabled: boolean) => void;
  setExporting: (exporting: boolean) => void;
  setExportProgress: (progress: ExportProgress | null) => void;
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
  toolRailWidth: INITIAL_LAYOUT.toolRailWidth,
  thumbStripHeight: INITIAL_LAYOUT.thumbStripHeight,
  areas: [],
  activeAreaIndex: -1,
  selection: null,
  canUndo: false,
  canRedo: false,
  keepArea: false,
  savedAreas: INITIAL_SAVED_AREAS.areas,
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
  preferences: INITIAL_PREFERENCES,
  preferencesModalOpen: false,
  shortcutsModalOpen: false,
  pixelArtMode: loadStoredString(STORAGE_PIXEL_ART_KEY) === "true",
  closeQueue: null,
  isExporting: false,
  exportProgress: null,
  toast: INITIAL_TOAST,

  setImage: (info) =>
    set((state) => {
      const view =
        state.preferences.openZoomMode === "100"
          ? {
              zoom: 1,
              stagePos: {
                x: Math.round((state.viewportSize.width - info.width) / 2),
                y: Math.round((state.viewportSize.height - info.height) / 2),
              },
            }
          : computeFitView(
              { width: info.width, height: info.height },
              state.viewportSize
            );
      const nextAreas = state.keepArea ? state.areas.map((a) => ({ ...a })) : [];
      const nextAreaIdx = state.keepArea ? state.activeAreaIndex : -1;
      const nextSel = nextAreaIdx >= 0 ? nextAreas[nextAreaIdx] ?? null : null;
      const baseDoc = createDefaultDocState();
      const doc: ImageDocState = {
        ...baseDoc,
        areas: nextAreas,
        activeAreaIndex: nextAreaIdx,
        history: [cloneSnapshot(nextAreas, nextAreaIdx)],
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
        zoom: view.zoom,
        stagePos: view.stagePos,
        areas: nextAreas,
        activeAreaIndex: nextAreaIdx,
        selection: nextSel,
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
      const fitted =
        state.preferences.openZoomMode === "100"
          ? {
              zoom: 1,
              stagePos: {
                x: Math.round((state.viewportSize.width - oriented.width) / 2),
                y: Math.round((state.viewportSize.height - oriented.height) / 2),
              },
            }
          : computeFitView(oriented, state.viewportSize);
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
    if (!state.preferences.confirmOnClose || !isDocDirty(state.docStates[target.path])) {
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
    if (!state.preferences.confirmOnClose) {
      return true;
    }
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
      canUndo: false,
      canRedo: false,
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
      const nextAreas = state.areas.map((r) =>
        rotateRect90CW(r, prevSize.width, prevSize.height)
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
        rotateRect90CCW(r, prevSize.width, prevSize.height)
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
      const nextAreas = state.areas.map((r) => flipRectHorizontal(r, size.width));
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
            rotation: state.rotation,
            flipH: nextFlipH,
            flipV: state.flipV,
            dirty: true,
          },
        },
        flipH: nextFlipH,
        areas: nextAreas,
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
      const nextAreas = state.areas.map((r) => flipRectVertical(r, size.height));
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
            rotation: state.rotation,
            flipH: state.flipH,
            flipV: nextFlipV,
            dirty: true,
          },
        },
        flipV: nextFlipV,
        areas: nextAreas,
        selection: nextSel,
      };
    }),

  setViewportSize: (viewportSize) => set({ viewportSize }),

  setToolRailWidth: (width, maxAllowed) =>
    set(() => {
      const clamped = clampToolRailWidth(width, maxAllowed);
      persistToolRailWidth(clamped);
      return { toolRailWidth: clamped };
    }),

  setThumbStripHeight: (height, maxAllowed) =>
    set(() => {
      const clamped = clampThumbStripHeight(height, maxAllowed);
      persistThumbStripHeight(clamped);
      return { thumbStripHeight: clamped };
    }),

  resetLayout: () =>
    set((state) => {
      persistToolRailWidth(DEFAULT_TOOL_RAIL_WIDTH);
      persistThumbStripHeight(DEFAULT_THUMB_STRIP_HEIGHT);
      return {
        toolRailWidth: DEFAULT_TOOL_RAIL_WIDTH,
        thumbStripHeight: DEFAULT_THUMB_STRIP_HEIGHT,
        ...(state.image
          ? computeFitView(
              getOrientedSize(state.image.width, state.image.height, state.rotation),
              state.viewportSize
            )
          : {}),
      };
    }),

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

  setSelection: (rect, recordHistory = false) =>
    set((state) => {
      const normalized = rect === null ? null : toPlainRect(rect);
      let nextAreas: Rect[];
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
      const hasTransform =
        existing.rotation !== 0 || existing.flipH || existing.flipV;
      const dirty = nextAreas.length > 0 ? true : hasTransform;

      const histUpdate = recordHistory
        ? pushDocSnapshot(existing, nextAreas, nextIdx)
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
      const areas = rawAreas.map(toPlainRect);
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
      const hasTransform =
        existing.rotation !== 0 || existing.flipH || existing.flipV;
      const histUpdate = recordHistory
        ? pushDocSnapshot(existing, areas, nextIdx)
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
            dirty: areas.length > 0 ? true : hasTransform,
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
        state.activeAreaIndex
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
      const newArea = clampRectToBounds(rawRect, size);
      const nextAreas = [...state.areas, newArea];
      const nextIdx = nextAreas.length - 1;
      const existing =
        state.docStates[state.image.path] ?? createDefaultDocState();
      const histUpdate = pushDocSnapshot(existing, nextAreas, nextIdx);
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
      const hasTransform =
        existing.rotation !== 0 || existing.flipH || existing.flipV;
      const histUpdate = pushDocSnapshot(existing, nextAreas, nextIdx);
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
            dirty: nextAreas.length > 0 ? true : hasTransform,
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
      const restored = cloneSnapshot(snap.areas, snap.activeAreaIndex);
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
        canUndo: nextIndex > 0,
        canRedo: nextIndex < existing.history.length - 1,
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            areas: restored.areas,
            activeAreaIndex: restored.activeAreaIndex,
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
      const restored = cloneSnapshot(snap.areas, snap.activeAreaIndex);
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
        canUndo: nextIndex > 0,
        canRedo: nextIndex < existing.history.length - 1,
        docStates: {
          ...state.docStates,
          [state.image.path]: {
            ...existing,
            areas: restored.areas,
            activeAreaIndex: restored.activeAreaIndex,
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
      areas: state.areas.map((a) => ({ ...a })),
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

  setPreferences: (patch) =>
    set((state) => {
      const next = sanitizePreferences({ ...state.preferences, ...patch });
      persistPreferences(next);
      return { preferences: next };
    }),

  resetPreferences: () =>
    set(() => {
      const next = { ...DEFAULT_PREFERENCES };
      persistPreferences(next);
      return { preferences: next };
    }),

  setPreferencesModalOpen: (preferencesModalOpen) =>
    set({ preferencesModalOpen }),

  setShortcutsModalOpen: (shortcutsModalOpen) => set({ shortcutsModalOpen }),

  setPixelArtMode: (pixelArtMode) => {
    saveStoredString(STORAGE_PIXEL_ART_KEY, String(pixelArtMode));
    set({ pixelArtMode });
  },

  setExporting: (isExporting) => set({ isExporting }),
  setExportProgress: (exportProgress) => set({ exportProgress }),
  setToast: (toast) => set({ toast }),
}));
