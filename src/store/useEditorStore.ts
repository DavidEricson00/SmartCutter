import { create } from "zustand";
import {
  getOrientedSize,
  Point,
  Rect,
  rotateCCW,
  rotateCW,
  rotateRect90CCW,
  rotateRect90CW,
  Rotation,
} from "../tools/rectangle/rectMath";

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

export type CenterModifierKey = "alt" | "ctrl";

const STORAGE_OUTPUT_DIR_KEY = "smart-cutter.outputDir";
const STORAGE_CENTER_KEY = "smart-cutter.centerModifierKey";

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
  rotation: Rotation;
  zoom: number;
  stagePos: Point;
  fitTrigger: number;
  selection: Rect | null;
  cursorPos: Point | null;
  outputDir: string;
  outputName: string;
  centerModifierKey: CenterModifierKey;
  isExporting: boolean;
  lastExport: ExportResult | null;
  error: string | null;

  setImage: (info: ImageInfo) => void;
  clearImage: () => void;
  rotateRight: () => void;
  rotateLeft: () => void;
  setZoomAndPos: (zoom: number, stagePos: Point) => void;
  requestFitToScreen: () => void;
  setSelection: (rect: Rect | null) => void;
  setCursorPos: (pos: Point | null) => void;
  setOutputDir: (dir: string) => void;
  setOutputName: (name: string) => void;
  setCenterModifierKey: (key: CenterModifierKey) => void;
  setExporting: (exporting: boolean) => void;
  setLastExport: (res: ExportResult | null) => void;
  setError: (err: string | null) => void;
}

export const useEditorStore = create<EditorState>((set) => ({
  image: null,
  rotation: 0,
  zoom: 1,
  stagePos: { x: 0, y: 0 },
  fitTrigger: 0,
  selection: null,
  cursorPos: null,
  outputDir: loadStoredString(STORAGE_OUTPUT_DIR_KEY),
  outputName: "",
  centerModifierKey:
    loadStoredString(STORAGE_CENTER_KEY) === "ctrl" ? "ctrl" : "alt",
  isExporting: false,
  lastExport: null,
  error: null,

  setImage: (info) =>
    set((state) => ({
      image: info,
      rotation: 0,
      selection: null,
      outputName: info.stem,
      lastExport: null,
      error: null,
      fitTrigger: state.fitTrigger + 1,
    })),

  clearImage: () =>
    set({
      image: null,
      rotation: 0,
      selection: null,
      cursorPos: null,
      lastExport: null,
      error: null,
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
      const nextSel = state.selection
        ? rotateRect90CW(state.selection, prevSize.width, prevSize.height)
        : null;
      return {
        rotation: nextRot,
        selection: nextSel,
        fitTrigger: state.fitTrigger + 1,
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
      const nextSel = state.selection
        ? rotateRect90CCW(state.selection, prevSize.width, prevSize.height)
        : null;
      return {
        rotation: nextRot,
        selection: nextSel,
        fitTrigger: state.fitTrigger + 1,
      };
    }),

  setZoomAndPos: (zoom, stagePos) => set({ zoom, stagePos }),

  requestFitToScreen: () =>
    set((state) => ({ fitTrigger: state.fitTrigger + 1 })),

  setSelection: (selection) => set({ selection }),

  setCursorPos: (cursorPos) => set({ cursorPos }),

  setOutputDir: (outputDir) => {
    saveStoredString(STORAGE_OUTPUT_DIR_KEY, outputDir);
    set({ outputDir });
  },

  setOutputName: (outputName) => set({ outputName }),

  setCenterModifierKey: (centerModifierKey) => {
    saveStoredString(STORAGE_CENTER_KEY, centerModifierKey);
    set({ centerModifierKey });
  },

  setExporting: (isExporting) => set({ isExporting }),
  setLastExport: (lastExport) => set({ lastExport }),
  setError: (error) => set({ error }),
}));
