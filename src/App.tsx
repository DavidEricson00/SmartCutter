import { useCallback, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import { X } from "lucide-react";
import { ImageCanvas } from "./canvas/ImageCanvas";
import { translate, TranslationKey } from "./i18n";
import { ConfirmCloseModal } from "./panels/ConfirmCloseModal";
import { ExportModal } from "./panels/ExportModal";
import { MenuBar } from "./panels/MenuBar";
import { PreferencesModal } from "./panels/PreferencesModal";
import { SavedAreasModal } from "./panels/SavedAreasModal";
import { ShortcutsModal } from "./panels/ShortcutsModal";
import { SizeMismatchModal } from "./panels/SizeMismatchModal";
import { StatusBar } from "./panels/StatusBar";
import { ThumbnailStrip } from "./panels/ThumbnailStrip";
import { ToolOptionsBar } from "./panels/ToolOptionsBar";
import { ToolRail } from "./panels/ToolRail";
import {
  resolveEffectiveOutputDir,
  resolveLanguage,
  resolveTheme,
} from "./store/preferences";
import {
  doesRectFitSize,
  ExportResult,
  ImageInfo,
  isAnyModalOpen,
  SavedArea,
  SpriteCellCount,
  TrimBounds,
  useEditorStore,
} from "./store/useEditorStore";
import {
  getOrientedSize,
  Rect,
  scaleRectToSize,
} from "./tools/rectangle/rectMath";
import { computeSpriteGridPreview } from "./tools/sprite/spriteMath";
import "./App.css";

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "bmp", "tif", "tiff", "gif", "ico"];

interface SpriteExportResult {
  outputSubfolder: string;
  exportedFiles: string[];
  exportedCount: number;
  skippedCount: number;
  columns: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  cancelled?: boolean;
}

interface TrimExportResult {
  outputPath: string;
  fileName: string;
  bounds: TrimBounds;
  jsonPath: string | null;
}

interface BatchCropSkipped {
  sourcePath: string;
  fileName: string;
  reason: string;
}

interface BatchCropResult {
  exportedFiles: string[];
  skipped: BatchCropSkipped[];
  cancelled?: boolean;
}

interface MultiCropResult {
  exportedFiles: string[];
  skipped: string[];
  cancelled?: boolean;
}

interface LoadedAreaJson {
  areas: Rect[];
  sourceWidth: number;
  sourceHeight: number;
  ignoredUnsupportedCount: number;
}

function tr(key: TranslationKey, vars?: Record<string, string | number>): string {
  const lang = resolveLanguage(useEditorStore.getState().preferences.language);
  return translate(lang, key, vars);
}

function App() {
  const image = useEditorStore((s) => s.image);
  const images = useEditorStore((s) => s.images);
  const activeTool = useEditorStore((s) => s.activeTool);
  const rotation = useEditorStore((s) => s.rotation);
  const flipH = useEditorStore((s) => s.flipH);
  const flipV = useEditorStore((s) => s.flipV);
  const sprite = useEditorStore((s) => s.sprite);
  const alphaThreshold = useEditorStore((s) => s.trim.alphaThreshold);
  const trimMargin = useEditorStore((s) => s.trim.margin);
  const preferences = useEditorStore((s) => s.preferences);
  const toast = useEditorStore((s) => s.toast);

  const setToolRailWidth = useEditorStore((s) => s.setToolRailWidth);
  const setThumbStripHeight = useEditorStore((s) => s.setThumbStripHeight);
  const setPreferences = useEditorStore((s) => s.setPreferences);
  const setPreferencesModalOpen = useEditorStore((s) => s.setPreferencesModalOpen);
  const setShortcutsModalOpen = useEditorStore((s) => s.setShortcutsModalOpen);
  const addImages = useEditorStore((s) => s.addImages);
  const requestCloseApp = useEditorStore((s) => s.requestCloseApp);
  const beginExportForCloseQueue = useEditorStore(
    (s) => s.beginExportForCloseQueue
  );
  const completeExportForCloseQueue = useEditorStore(
    (s) => s.completeExportForCloseQueue
  );
  const discardCurrentInCloseQueue = useEditorStore(
    (s) => s.discardCurrentInCloseQueue
  );
  const discardAllInCloseQueue = useEditorStore((s) => s.discardAllInCloseQueue);
  const markExported = useEditorStore((s) => s.markExported);
  const setOutputDir = useEditorStore((s) => s.setOutputDir);
  const setAreas = useEditorStore((s) => s.setAreas);
  const setKeepArea = useEditorStore((s) => s.setKeepArea);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const setSizeMismatchPrompt = useEditorStore((s) => s.setSizeMismatchPrompt);
  const setLastCropAction = useEditorStore((s) => s.setLastCropAction);
  const setSpriteCount = useEditorStore((s) => s.setSpriteCount);
  const setSpriteCountLoading = useEditorStore((s) => s.setSpriteCountLoading);
  const setTrimPreviewBounds = useEditorStore((s) => s.setTrimPreviewBounds);
  const setTrimPreviewLoading = useEditorStore((s) => s.setTrimPreviewLoading);
  const openExportModal = useEditorStore((s) => s.openExportModal);
  const closeExportModal = useEditorStore((s) => s.closeExportModal);
  const isExporting = useEditorStore((s) => s.isExporting);
  const exportModalOpen = useEditorStore((s) => s.exportModalOpen);
  const exportProgress = useEditorStore((s) => s.exportProgress);
  const setExporting = useEditorStore((s) => s.setExporting);
  const setExportProgress = useEditorStore((s) => s.setExportProgress);
  const setToast = useEditorStore((s) => s.setToast);

  // Listen to real-time export progress emitted by Rust worker threads
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    listen<{ current: number; total: number; exported: number }>(
      "export-progress",
      (event) => {
        const prev = useEditorStore.getState().exportProgress;
        setExportProgress({
          current: event.payload.current,
          total: event.payload.total,
          exported: event.payload.exported,
          cancelling: prev?.cancelling ?? false,
        });
      }
    )
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [setExportProgress]);

  const handleCancelExport = useCallback(() => {
    const prev = useEditorStore.getState().exportProgress;
    setExportProgress({
      current: prev?.current ?? 0,
      total: prev?.total ?? 1,
      exported: prev?.exported ?? 0,
      cancelling: true,
    });
    void invoke("cancel_export").catch(() => {});
  }, [setExportProgress]);

  const showCancelledToast = useCallback(
    (exportedCount: number) => {
      if (exportedCount > 0) {
        setToast({
          kind: "warning",
          title: tr("toast.exportCancelledSome", { count: exportedCount }),
        });
      } else {
        setToast({
          kind: "warning",
          title: tr("toast.exportCancelledNone"),
          detail: tr("toast.exportCancelledNoneDetail"),
        });
      }
    },
    [setToast]
  );

  const allowWindowCloseRef = useRef(false);
  const workspaceRef = useRef<HTMLElement>(null);
  const stageColumnRef = useRef<HTMLDivElement>(null);

  // Sync theme (System / Dark / Light) live with OS preference
  useEffect(() => {
    const applyTheme = (systemDark?: boolean) => {
      const resolved = resolveTheme(preferences.theme, systemDark);
      document.documentElement.dataset.theme = resolved;
    };

    applyTheme();
    if (preferences.theme !== "system" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => applyTheme(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [preferences.theme]);

  // Sync UI scale and document lang
  useEffect(() => {
    document.documentElement.style.setProperty(
      "--ui-scale",
      String(preferences.uiScale / 100)
    );
  }, [preferences.uiScale]);

  useEffect(() => {
    document.documentElement.lang = resolveLanguage(preferences.language);
  }, [preferences.language]);

  const handleRailSplitterPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);
      const startX = e.clientX;
      const startWidth = useEditorStore.getState().toolRailWidth;
      const wsWidth = workspaceRef.current?.getBoundingClientRect().width ?? 1000;
      const maxAllowed = Math.max(40, wsWidth - 260);

      const onMove = (ev: PointerEvent) => {
        setToolRailWidth(startWidth + (ev.clientX - startX), maxAllowed);
      };
      const onUp = () => {
        target.removeEventListener("pointermove", onMove);
        target.removeEventListener("pointerup", onUp);
        target.removeEventListener("pointercancel", onUp);
      };
      target.addEventListener("pointermove", onMove);
      target.addEventListener("pointerup", onUp);
      target.addEventListener("pointercancel", onUp);
    },
    [setToolRailWidth]
  );

  const handleThumbSplitterPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);
      const startY = e.clientY;
      const startHeight = useEditorStore.getState().thumbStripHeight;
      const colHeight = stageColumnRef.current?.getBoundingClientRect().height ?? 600;
      const maxAllowed = Math.max(44, Math.min(220, Math.floor(colHeight * 0.45)));

      const onMove = (ev: PointerEvent) => {
        setThumbStripHeight(startHeight + (startY - ev.clientY), maxAllowed);
      };
      const onUp = () => {
        target.removeEventListener("pointermove", onMove);
        target.removeEventListener("pointerup", onUp);
        target.removeEventListener("pointercancel", onUp);
      };
      target.addEventListener("pointermove", onMove);
      target.addEventListener("pointerup", onUp);
      target.addEventListener("pointercancel", onUp);
    },
    [setThumbStripHeight]
  );

  const destroyWindowNow = useCallback(async () => {
    allowWindowCloseRef.current = true;
    try {
      await getCurrentWindow().destroy();
    } catch (err) {
      allowWindowCloseRef.current = false;
      setToast({
        kind: "error",
        title: tr("toast.cantCloseWindow"),
        detail: String(err),
      });
    }
  }, [setToast]);

  // Block default browser context menu everywhere while keeping keyboard copy/paste/cut in inputs
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    window.addEventListener("contextmenu", onContextMenu);
    return () => window.removeEventListener("contextmenu", onContextMenu);
  }, []);

  // Auto-dismiss non-error toasts after 4.5s
  useEffect(() => {
    if (!toast || toast.kind === "error") return;
    const timer = window.setTimeout(() => {
      setToast(null);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [setToast, toast]);

  const openImagePaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      const loaded: ImageInfo[] = [];
      const errors: string[] = [];

      for (const path of paths) {
        try {
          const info = await invoke<ImageInfo>("inspect_image", { path });
          loaded.push(info);
        } catch (err) {
          const name = path.split(/[/\\]/).pop() ?? path;
          errors.push(`${name}: ${String(err)}`);
        }
      }

      if (loaded.length > 0) {
        addImages(loaded);
      }
      if (errors.length > 0) {
        setToast({
          kind: loaded.length > 0 ? "warning" : "error",
          title:
            errors.length === 1
              ? tr("toast.cantOpenOne")
              : tr("toast.cantOpenMany", { count: errors.length }),
          detail: errors.join("; "),
        });
      }
    },
    [addImages, setToast]
  );

  const handleOpenImagesDialog = useCallback(async () => {
    try {
      const selected = await open({
        multiple: true,
        filters: [{ name: "Images", extensions: IMAGE_EXTENSIONS }],
      });
      if (Array.isArray(selected) && selected.length > 0) {
        await openImagePaths(selected);
      } else if (typeof selected === "string" && (selected as string).length > 0) {
        await openImagePaths([selected]);
      }
    } catch (err) {
      setToast({
        kind: "error",
        title: tr("toast.fileDialogErr"),
        detail: String(err),
      });
    }
  }, [openImagePaths, setToast]);

  const handlePasteImage = useCallback(async () => {
    try {
      const result = await invoke<{ opened: ImageInfo[]; failed: string[] }>(
        "paste_clipboard_image"
      );
      if (result.opened.length > 0) {
        addImages(result.opened);
      }
      if (result.failed.length > 0) {
        const preview = result.failed.slice(0, 2).join(" | ");
        const extra =
          result.failed.length > 2 ? ` (+${result.failed.length - 2})` : "";
        setToast({
          kind: "warning",
          title:
            result.opened.length > 0
              ? tr("toast.pastedPartial", {
                  opened: result.opened.length,
                  failed: result.failed.length,
                })
              : tr("toast.pasteErr"),
          detail: `${preview}${extra}`,
        });
      } else if (result.opened.length === 1) {
        const info = result.opened[0];
        setToast({
          kind: "success",
          title: tr("toast.pastedImage"),
          detail: `${info.width}×${info.height} px`,
        });
      } else if (result.opened.length > 1) {
        setToast({
          kind: "success",
          title: tr("toast.pastedImages", { count: result.opened.length }),
        });
      }
    } catch (err) {
      setToast({
        kind: "warning",
        title: tr("toast.pasteErr"),
        detail: String(err),
      });
    }
  }, [addImages, setToast]);

  const handleCopyCrop = useCallback(async () => {
    const state = useEditorStore.getState();
    if (!state.image || !state.selection) {
      setToast({
        kind: "warning",
        title: tr("toast.selectToCopy"),
      });
      return;
    }
    try {
      const [w, h] = await invoke<[number, number]>("copy_crop_to_clipboard", {
        sourcePath: state.image.path,
        rotation: state.rotation,
        flipH: state.flipH,
        flipV: state.flipV,
        area: state.selection,
      });
      setToast({
        kind: "success",
        title: tr("toast.copiedCrop", { w, h }),
      });
    } catch (err) {
      setToast({
        kind: "error",
        title: tr("toast.copyErr"),
        detail: String(err),
      });
    }
  }, [setToast]);

  const handleCloseActiveImage = useCallback(() => {
    const state = useEditorStore.getState();
    if (state.activeImageIndex >= 0) {
      state.requestCloseImage(state.activeImageIndex);
    }
  }, []);

  // Open images passed via OS "Open with Smart Cutter" (initial args + single-instance event)
  useEffect(() => {
    invoke<string[]>("get_launch_files")
      .then((paths) => {
        if (paths.length > 0) void openImagePaths(paths);
      })
      .catch(() => {
        // Running outside Tauri
      });

    let unlisten: (() => void) | undefined;
    let active = true;
    listen<string[]>("open-files", (event) => {
      if (active && Array.isArray(event.payload) && event.payload.length > 0) {
        void openImagePaths(event.payload);
      }
    })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch(() => {
        // Running outside Tauri
      });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [openImagePaths]);

  const handlePickOutputDir = useCallback(async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
      });
      if (typeof selected === "string" && selected.length > 0) {
        const mode = useEditorStore.getState().preferences.outputDirMode;
        if (mode === "fixed") {
          setPreferences({ fixedOutputDir: selected });
        } else {
          setOutputDir(selected);
          if (mode === "same-as-image") {
            setPreferences({ outputDirMode: "last" });
          }
        }
      }
    } catch (err) {
      setToast({
        kind: "error",
        title: tr("toast.folderDialogErr"),
        detail: String(err),
      });
    }
  }, [setOutputDir, setPreferences, setToast]);

  const handleSaveAreaJson = useCallback(async () => {
    const state = useEditorStore.getState();
    if (!state.image || state.areas.length === 0) {
      setToast({
        kind: "warning",
        title: tr("toast.noSelectionToSave"),
      });
      return;
    }
    try {
      const targetPath = await save({
        defaultPath: `${state.image.stem}_area.json`,
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (!targetPath) return;
      const oriented = getOrientedSize(
        state.image.width,
        state.image.height,
        state.rotation
      );
      await invoke("save_area_json", {
        path: targetPath,
        area: {
          areas: state.areas,
          sourceWidth: oriented.width,
          sourceHeight: oriented.height,
        },
      });
      setToast({
        kind: "success",
        title: tr("toast.areaSavedJson"),
        detail:
          state.areas.length === 1
            ? `${state.areas[0].width}×${state.areas[0].height} (${state.areas[0].x}, ${state.areas[0].y})`
            : tr("toast.nAreasSaved", { count: state.areas.length }),
      });
    } catch (err) {
      setToast({
        kind: "error",
        title: tr("toast.saveAreaErr"),
        detail: String(err),
      });
    }
  }, [setToast]);

  const handleLoadAreaJson = useCallback(async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (typeof selected !== "string" || selected.length === 0) return;

      const loaded = await invoke<LoadedAreaJson>("load_area_json", {
        path: selected,
      });
      setActiveTool("rectangle");
      setKeepArea(true);

      const state = useEditorStore.getState();
      if (state.image) {
        const oriented = getOrientedSize(
          state.image.width,
          state.image.height,
          state.rotation
        );
        if (
          oriented.width !== loaded.sourceWidth ||
          oriented.height !== loaded.sourceHeight
        ) {
          const policy = state.preferences.sizeMismatchPolicy;
          if (policy === "keep") {
            setAreas(loaded.areas, 0);
          } else if (policy === "scale") {
            setAreas(
              loaded.areas.map((a) =>
                scaleRectToSize(
                  a,
                  { width: loaded.sourceWidth, height: loaded.sourceHeight },
                  oriented
                )
              ),
              0
            );
          } else {
            setSizeMismatchPrompt({
              area: {
                areas: loaded.areas,
                sourceWidth: loaded.sourceWidth,
                sourceHeight: loaded.sourceHeight,
              },
              mode: "single",
              targetPaths: [state.image.path],
              resolvedItems: [],
            });
            if (loaded.ignoredUnsupportedCount > 0) {
              setToast({
                kind: "warning",
                title: tr("toast.someRemovedIgnored"),
                detail: tr("toast.removedShapesIgnored", {
                  count: loaded.ignoredUnsupportedCount,
                }),
              });
            }
            return;
          }
        } else {
          setAreas(loaded.areas, 0);
        }
      } else {
        setAreas(loaded.areas, 0);
      }

      if (loaded.ignoredUnsupportedCount > 0) {
        setToast({
          kind: "warning",
          title: tr("toast.areaLoadedWarnings"),
          detail: tr("toast.removedShapesIgnored", {
            count: loaded.ignoredUnsupportedCount,
          }),
        });
      } else {
        setToast({
          kind: "success",
          title: tr("toast.areaLoaded"),
          detail:
            loaded.areas.length === 1
              ? `${loaded.areas[0].width}×${loaded.areas[0].height} (${loaded.areas[0].x}, ${loaded.areas[0].y})`
              : tr("toast.nAreasLoaded", { count: loaded.areas.length }),
        });
      }
    } catch (err) {
      setToast({
        kind: "error",
        title: tr("toast.loadAreaErr"),
        detail: String(err),
      });
    }
  }, [setActiveTool, setAreas, setKeepArea, setSizeMismatchPrompt, setToast]);

  // Live tight-bounds preview when Trim tool is active
  useEffect(() => {
    if (activeTool !== "trim" || !image) {
      setTrimPreviewLoading(false);
      return;
    }

    let cancelled = false;
    setTrimPreviewLoading(true);

    invoke<TrimBounds | null>("compute_trim_bounds", {
      sourcePath: image.path,
      rotation,
      flipH,
      flipV,
      alphaThreshold,
      margin: trimMargin,
    })
      .then((bounds) => {
        if (!cancelled) {
          setTrimPreviewBounds(bounds);
          setTrimPreviewLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setTrimPreviewBounds(null);
          setTrimPreviewLoading(false);
          setToast({
            kind: "error",
            title: tr("toast.trimErr"),
            detail: String(err),
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeTool,
    alphaThreshold,
    flipH,
    flipV,
    image,
    rotation,
    setToast,
    setTrimPreviewBounds,
    setTrimPreviewLoading,
    trimMargin,
  ]);

  // Live non-empty file count when Sprite tool is active with skipEmpty enabled
  useEffect(() => {
    if (activeTool !== "sprite" || !image || !sprite.skipEmpty) {
      setSpriteCount(null);
      setSpriteCountLoading(false);
      return;
    }

    const oriented = getOrientedSize(image.width, image.height, rotation);
    const preview = computeSpriteGridPreview(oriented.width, oriented.height, sprite);
    if (preview.error || preview.exceedsSafeLimit) {
      setSpriteCount(null);
      setSpriteCountLoading(false);
      return;
    }

    let cancelled = false;
    setSpriteCountLoading(true);

    const timer = window.setTimeout(() => {
      invoke<SpriteCellCount>("count_sprite_cells", {
        request: {
          sourcePath: image.path,
          rotation,
          flipH,
          flipV,
          mode: sprite.mode,
          cellWidth: sprite.cellWidth,
          cellHeight: sprite.cellHeight,
          columns: sprite.columns,
          rows: sprite.rows,
          margin: sprite.margin,
          spacing: sprite.spacing,
          offsetX: sprite.offsetX,
          offsetY: sprite.offsetY,
          skipEmpty: sprite.skipEmpty,
        },
      })
        .then((res) => {
          if (!cancelled) {
            setSpriteCount(res);
            setSpriteCountLoading(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSpriteCount(null);
            setSpriteCountLoading(false);
          }
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    activeTool,
    flipH,
    flipV,
    image,
    rotation,
    setSpriteCount,
    setSpriteCountLoading,
    sprite.cellHeight,
    sprite.cellWidth,
    sprite.columns,
    sprite.margin,
    sprite.mode,
    sprite.offsetX,
    sprite.offsetY,
    sprite.rows,
    sprite.skipEmpty,
    sprite.spacing,
  ]);

  const maybeOpenExportFolder = useCallback(async (folderPath: string) => {
    if (!useEditorStore.getState().preferences.openFolderAfterExport) return;
    try {
      await invoke("open_folder", { path: folderPath });
    } catch {
      // Ignore outside Tauri or if OS opener fails
    }
  }, []);

  const executeExport = useCallback(
    async (modeOverride?: "active" | "batch") => {
      const state = useEditorStore.getState();
      const mode = modeOverride ?? state.exportModalMode;
      const prefs = state.preferences;
      const effectiveDir = resolveEffectiveOutputDir(
        prefs,
        state.outputDir,
        state.image?.path
      );

      if (!effectiveDir) {
        openExportModal(mode);
        setToast({
          kind: "warning",
          title: tr("toast.pickOutputDirFirst"),
        });
        return;
      }

      const formatArgs = {
        outputFormat: prefs.outputFormat,
        jpegQuality: prefs.jpegQuality,
        namePattern: prefs.namePattern.trim() || null,
      };
      const formatLabel =
        prefs.outputFormat === "webp"
          ? "WebP"
          : prefs.outputFormat === "jpeg"
            ? `JPEG (${prefs.jpegQuality}%)`
            : "PNG";

      try {
        setExporting(true);
        setExportProgress({ current: 0, total: 1, exported: 0 });

        if (mode === "batch") {
          if (!state.selection || state.images.length === 0) {
            setToast({
              kind: "warning",
              title: tr("toast.drawBeforeBatch"),
            });
            return;
          }
          setExportProgress({
            current: 0,
            total: state.images.length,
            exported: 0,
          });
          const res = await invoke<BatchCropResult>("export_batch_items_png", {
            recipe: {
              outputDir: effectiveDir,
              rotation: 0,
              flipH: false,
              flipV: false,
              ...formatArgs,
              items: state.images.map((i) => {
                const doc = state.docStates[i.path];
                return {
                  sourcePath: i.path,
                  x: state.selection!.x,
                  y: state.selection!.y,
                  width: state.selection!.width,
                  height: state.selection!.height,
                  rotation: doc?.rotation ?? 0,
                  flipH: doc?.flipH ?? false,
                  flipV: doc?.flipV ?? false,
                  areaIndex: null,
                };
              }),
            },
          });
          if (res.cancelled) {
            closeExportModal();
            showCancelledToast(res.exportedFiles.length);
            return;
          }
          const skippedPaths = new Set(res.skipped.map((s) => s.sourcePath));
          markExported(
            state.images
              .map((i) => i.path)
              .filter((p) => !skippedPaths.has(p))
          );
          closeExportModal();
          if (res.skipped.length > 0) {
            setToast({
              kind: "warning",
              title: tr("toast.batchPartial", {
                exported: res.exportedFiles.length,
                skipped: res.skipped.length,
              }),
              detail: res.skipped.map((s) => `${s.fileName}: ${s.reason}`).join("; "),
            });
          } else {
            setToast({
              kind: "success",
              title: tr("toast.batchSuccess", { count: res.exportedFiles.length }),
              detail: tr("toast.batchSuccessDetail", {
                w: state.selection.width,
                h: state.selection.height,
              }),
            });
          }
          if (res.exportedFiles.length > 0) {
            await maybeOpenExportFolder(effectiveDir);
          }
          return;
        }

        if (state.activeTool === "sprite") {
          if (!state.image) return;
          const res = await invoke<SpriteExportResult>("export_sprite_sheet", {
            recipe: {
              sourcePath: state.image.path,
              outputDir: effectiveDir,
              outputName: state.outputName.trim() || state.image.stem,
              rotation: state.rotation,
              flipH: state.flipH,
              flipV: state.flipV,
              mode: state.sprite.mode,
              cellWidth: state.sprite.cellWidth,
              cellHeight: state.sprite.cellHeight,
              columns: state.sprite.columns,
              rows: state.sprite.rows,
              margin: state.sprite.margin,
              spacing: state.sprite.spacing,
              offsetX: state.sprite.offsetX,
              offsetY: state.sprite.offsetY,
              skipEmpty: state.sprite.skipEmpty,
              ...formatArgs,
            },
          });
          if (res.cancelled) {
            closeExportModal();
            showCancelledToast(res.exportedCount);
            return;
          }
          const folderName =
            res.outputSubfolder.split(/[/\\]/).pop() ?? res.outputSubfolder;
          markExported([state.image.path]);
          setLastCropAction({ kind: "sprite", settings: { ...state.sprite } });
          closeExportModal();
          setToast({
            kind: "success",
            title: tr("toast.spritesSaved", {
              count: res.exportedCount,
              folder: folderName,
            }),
            detail:
              res.skippedCount > 0
                ? tr("toast.spritesDetailSkipped", {
                    w: res.cellWidth,
                    h: res.cellHeight,
                    skipped: res.skippedCount,
                  })
                : tr("toast.spritesDetail", {
                    w: res.cellWidth,
                    h: res.cellHeight,
                  }),
          });
          await maybeOpenExportFolder(res.outputSubfolder);
          if (state.closeQueue?.awaitingExport) {
            if (completeExportForCloseQueue() === "close-app") {
              await destroyWindowNow();
            }
          }
          return;
        }

        if (state.activeTool === "trim") {
          if (!state.image) return;
          const res = await invoke<TrimExportResult>("export_trim_png", {
            recipe: {
              sourcePath: state.image.path,
              outputDir: effectiveDir,
              outputName: state.outputName.trim() || state.image.stem,
              rotation: state.rotation,
              flipH: state.flipH,
              flipV: state.flipV,
              alphaThreshold: state.trim.alphaThreshold,
              margin: state.trim.margin,
              saveJson: state.trim.saveJson,
              ...formatArgs,
            },
          });
          markExported([state.image.path]);
          setLastCropAction({ kind: "trim", settings: { ...state.trim } });
          closeExportModal();
          setToast({
            kind: "success",
            title: tr("toast.exportedFile", { file: res.fileName }),
            detail: `${tr("toast.trimDetail", {
              w: res.bounds.width,
              h: res.bounds.height,
            })}${res.jsonPath ? " + JSON" : ""}`,
          });
          await maybeOpenExportFolder(effectiveDir);
          if (state.closeQueue?.awaitingExport) {
            if (completeExportForCloseQueue() === "close-app") {
              await destroyWindowNow();
            }
          }
          return;
        }

        // Multi-area crop (2+ numbered areas)
        if (state.image && state.areas.length > 1) {
          setExportProgress({
            current: 0,
            total: state.areas.length,
            exported: 0,
          });
          const res = await invoke<MultiCropResult>("export_multi_crop_png", {
            recipe: {
              sourcePath: state.image.path,
              outputDir: effectiveDir,
              outputName: state.outputName.trim() || state.image.stem,
              rotation: state.rotation,
              flipH: state.flipH,
              flipV: state.flipV,
              areas: state.areas,
              ...formatArgs,
            },
          });
          if (res.cancelled) {
            closeExportModal();
            showCancelledToast(res.exportedFiles.length);
            return;
          }
          markExported([state.image.path]);
          setLastCropAction({
            kind: "rect",
            areas: state.areas.map((a) => ({ ...a })),
          });
          closeExportModal();
          if (res.skipped.length > 0) {
            setToast({
              kind: "warning",
              title: tr("toast.multiPartial", {
                exported: res.exportedFiles.length,
                skipped: res.skipped.length,
              }),
              detail: res.skipped.join("; "),
            });
          } else {
            setToast({
              kind: "success",
              title: tr("toast.multiSuccess", { count: res.exportedFiles.length }),
              detail: formatLabel,
            });
          }
          if (res.exportedFiles.length > 0) {
            await maybeOpenExportFolder(effectiveDir);
          }
          if (state.closeQueue?.awaitingExport) {
            if (completeExportForCloseQueue() === "close-app") {
              await destroyWindowNow();
            }
          }
          return;
        }

        // Single rectangular crop
        if (!state.image || !state.selection) {
          setToast({
            kind: "warning",
            title: tr("export.drawSelectionFirst"),
          });
          return;
        }
        const oriented = getOrientedSize(
          state.image.width,
          state.image.height,
          state.rotation
        );
        if (!doesRectFitSize(state.selection, oriented)) {
          setToast({
            kind: "warning",
            title: tr("toast.outOfBoundsTitle"),
            detail: tr("toast.outOfBoundsDetail", {
              iw: oriented.width,
              ih: oriented.height,
              aw: state.selection.width,
              ah: state.selection.height,
              ax: state.selection.x,
              ay: state.selection.y,
            }),
          });
          return;
        }
        const res = await invoke<ExportResult>("export_crop_png", {
          recipe: {
            sourcePath: state.image.path,
            outputDir: effectiveDir,
            outputName: state.outputName.trim() || state.image.stem,
            rotation: state.rotation,
            flipH: state.flipH,
            flipV: state.flipV,
            x: state.selection.x,
            y: state.selection.y,
            width: state.selection.width,
            height: state.selection.height,
            ...formatArgs,
          },
        });
        markExported([state.image.path]);
        setLastCropAction({
          kind: "rect",
          areas: [{ ...state.selection }],
        });
        closeExportModal();
        setToast({
          kind: "success",
          title: tr("toast.exportedFile", { file: res.fileName }),
          detail: tr("toast.singleDetail", {
            w: res.width,
            h: res.height,
            format: formatLabel,
          }),
        });
        await maybeOpenExportFolder(effectiveDir);
        if (state.closeQueue?.awaitingExport) {
          if (completeExportForCloseQueue() === "close-app") {
            await destroyWindowNow();
          }
        }
      } catch (err) {
        if (String(err).includes("CANCELLED")) {
          closeExportModal();
          showCancelledToast(0);
        } else {
          setToast({
            kind: "error",
            title: tr("toast.exportErr"),
            detail: String(err),
          });
        }
      } finally {
        setExporting(false);
        setExportProgress(null);
      }
    },
    [
      closeExportModal,
      completeExportForCloseQueue,
      destroyWindowNow,
      markExported,
      maybeOpenExportFolder,
      openExportModal,
      setExportProgress,
      setExporting,
      setLastCropAction,
      setToast,
      showCancelledToast,
    ]
  );

  const exportBatchItems = useCallback(
    async (items: Array<{ sourcePath: string; area: Rect; areaIndex?: number }>) => {
      const state = useEditorStore.getState();
      const prefs = state.preferences;
      const effectiveDir = resolveEffectiveOutputDir(
        prefs,
        state.outputDir,
        state.image?.path
      );
      if (!effectiveDir) {
        setToast({
          kind: "warning",
          title: tr("toast.pickOutputDirFirst"),
        });
        openExportModal("active");
        return;
      }
      try {
        setExporting(true);
        setExportProgress({ current: 0, total: items.length, exported: 0 });
        const res = await invoke<BatchCropResult>("export_batch_items_png", {
          recipe: {
            outputDir: effectiveDir,
            rotation: 0,
            flipH: false,
            flipV: false,
            outputFormat: prefs.outputFormat,
            jpegQuality: prefs.jpegQuality,
            namePattern: prefs.namePattern.trim() || null,
            items: items.map((it) => {
              const doc = state.docStates[it.sourcePath];
              return {
                sourcePath: it.sourcePath,
                x: it.area.x,
                y: it.area.y,
                width: it.area.width,
                height: it.area.height,
                rotation: doc?.rotation ?? 0,
                flipH: doc?.flipH ?? false,
                flipV: doc?.flipV ?? false,
                areaIndex: it.areaIndex ?? null,
              };
            }),
          },
        });
        if (res.cancelled) {
          showCancelledToast(res.exportedFiles.length);
          return;
        }
        const skippedPaths = new Set(res.skipped.map((s) => s.sourcePath));
        markExported(
          items.map((i) => i.sourcePath).filter((p) => !skippedPaths.has(p))
        );
        if (res.skipped.length > 0) {
          setToast({
            kind: "warning",
            title: tr("toast.batchPartial", {
              exported: res.exportedFiles.length,
              skipped: res.skipped.length,
            }),
            detail: res.skipped.map((s) => `${s.fileName}: ${s.reason}`).join("; "),
          });
        } else {
          setToast({
            kind: "success",
            title: tr("toast.batchSavedApplied", {
              count: res.exportedFiles.length,
            }),
            detail: tr("toast.batchSavedAppliedDetail"),
          });
        }
        if (res.exportedFiles.length > 0) {
          await maybeOpenExportFolder(effectiveDir);
        }
      } catch (err) {
        setToast({
          kind: "error",
          title: tr("toast.batchErr"),
          detail: String(err),
        });
      } finally {
        setExporting(false);
        setExportProgress(null);
      }
    },
    [
      markExported,
      maybeOpenExportFolder,
      openExportModal,
      setExportProgress,
      setExporting,
      setToast,
      showCancelledToast,
    ]
  );

  const handleApplySavedArea = useCallback(
    (area: SavedArea) => {
      const state = useEditorStore.getState();
      if (!state.image) return;
      const oriented = getOrientedSize(
        state.image.width,
        state.image.height,
        state.rotation
      );
      setActiveTool("rectangle");
      if (
        oriented.width === area.sourceWidth &&
        oriented.height === area.sourceHeight
      ) {
        setAreas(area.areas, 0);
        return;
      }
      const policy = state.preferences.sizeMismatchPolicy;
      if (policy === "keep") {
        setAreas(area.areas, 0);
        return;
      }
      if (policy === "scale") {
        setAreas(
          area.areas.map((a) =>
            scaleRectToSize(
              a,
              { width: area.sourceWidth, height: area.sourceHeight },
              oriented
            )
          ),
          0
        );
        return;
      }
      setSizeMismatchPrompt({
        area,
        mode: "single",
        targetPaths: [state.image.path],
        resolvedItems: [],
      });
    },
    [setActiveTool, setAreas, setSizeMismatchPrompt]
  );

  const handleApplySavedAreaToAll = useCallback(
    (area: SavedArea) => {
      const state = useEditorStore.getState();
      if (state.images.length === 0) return;

      const policy = state.preferences.sizeMismatchPolicy;
      const resolved: Array<{
        sourcePath: string;
        area: Rect;
        areaIndex?: number;
      }> = [];
      const mismatchedPaths: string[] = [];
      const isMulti = area.areas.length > 1;

      for (const img of state.images) {
        const doc = state.docStates[img.path];
        const oriented = getOrientedSize(img.width, img.height, doc?.rotation ?? 0);
        if (
          oriented.width === area.sourceWidth &&
          oriented.height === area.sourceHeight
        ) {
          area.areas.forEach((a, idx) => {
            resolved.push({
              sourcePath: img.path,
              area: a,
              areaIndex: isMulti ? idx + 1 : undefined,
            });
          });
        } else if (policy === "keep") {
          area.areas.forEach((a, idx) => {
            resolved.push({
              sourcePath: img.path,
              area: a,
              areaIndex: isMulti ? idx + 1 : undefined,
            });
          });
        } else if (policy === "scale") {
          area.areas.forEach((a, idx) => {
            resolved.push({
              sourcePath: img.path,
              area: scaleRectToSize(
                a,
                { width: area.sourceWidth, height: area.sourceHeight },
                oriented
              ),
              areaIndex: isMulti ? idx + 1 : undefined,
            });
          });
        } else {
          mismatchedPaths.push(img.path);
        }
      }

      if (mismatchedPaths.length === 0) {
        void exportBatchItems(resolved);
        return;
      }

      setSizeMismatchPrompt({
        area,
        mode: "batch",
        targetPaths: mismatchedPaths,
        resolvedItems: resolved,
      });
    },
    [exportBatchItems, setSizeMismatchPrompt]
  );

  const handleResolveSizeMismatch = useCallback(
    (choice: "keep" | "scale", applyToAll: boolean) => {
      const state = useEditorStore.getState();
      const prompt = state.sizeMismatchPrompt;
      if (!prompt || prompt.targetPaths.length === 0) return;

      const computeAreasForPath = (
        path: string,
        rot: 0 | 90 | 180 | 270
      ): Rect[] => {
        const img = state.images.find((i) => i.path === path);
        if (!img || choice === "keep") {
          return prompt.area.areas;
        }
        const targetSize = getOrientedSize(img.width, img.height, rot);
        return prompt.area.areas.map((a) =>
          scaleRectToSize(
            a,
            { width: prompt.area.sourceWidth, height: prompt.area.sourceHeight },
            targetSize
          )
        );
      };

      if (prompt.mode === "single") {
        const nextAreas = computeAreasForPath(prompt.targetPaths[0], state.rotation);
        setAreas(nextAreas, 0);
        setSizeMismatchPrompt(null);
        return;
      }

      const pathsToResolve = applyToAll
        ? prompt.targetPaths
        : [prompt.targetPaths[0]];
      const remaining = applyToAll ? [] : prompt.targetPaths.slice(1);
      const isMulti = prompt.area.areas.length > 1;
      const added: Array<{
        sourcePath: string;
        area: Rect;
        areaIndex?: number;
      }> = [];
      for (const p of pathsToResolve) {
        const doc = state.docStates[p];
        const nextAreas = computeAreasForPath(p, doc?.rotation ?? 0);
        nextAreas.forEach((area, idx) => {
          added.push({
            sourcePath: p,
            area,
            areaIndex: isMulti ? idx + 1 : undefined,
          });
        });
      }
      const nextResolved = [...prompt.resolvedItems, ...added];

      if (remaining.length === 0) {
        setSizeMismatchPrompt(null);
        void exportBatchItems(nextResolved);
      } else {
        setSizeMismatchPrompt({
          ...prompt,
          targetPaths: remaining,
          resolvedItems: nextResolved,
        });
      }
    },
    [exportBatchItems, setAreas, setSizeMismatchPrompt]
  );

  const handleRepeatLastCrop = useCallback(async () => {
    const state = useEditorStore.getState();
    if (!state.lastCropAction) {
      setToast({
        kind: "warning",
        title: tr("toast.noLastCrop"),
      });
      return;
    }
    if (!state.image) {
      setToast({
        kind: "warning",
        title: tr("toast.openImageFirst"),
      });
      return;
    }

    const action = state.lastCropAction;
    if (action.kind === "rect") {
      setActiveTool("rectangle");
      setAreas(
        action.areas.map((a) => ({ ...a })),
        0
      );
    } else if (action.kind === "sprite") {
      setActiveTool("sprite");
      useEditorStore.getState().updateSprite(action.settings);
    } else if (action.kind === "trim") {
      setActiveTool("trim");
      useEditorStore.getState().updateTrim(action.settings);
    }

    await executeExport("active");
  }, [executeExport, setActiveTool, setAreas, setToast]);

  // Confirm before closing window if there are unexported changes
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let active = true;

    getCurrentWindow()
      .onCloseRequested((event) => {
        if (allowWindowCloseRef.current) return;
        const canClose = requestCloseApp();
        if (!canClose) {
          event.preventDefault();
        }
      })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch(() => {
        // Running outside Tauri window
      });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [requestCloseApp]);

  const handleDiscardCurrentInQueue = useCallback(() => {
    const outcome = discardCurrentInCloseQueue();
    if (outcome === "close-app") {
      void destroyWindowNow();
    }
  }, [destroyWindowNow, discardCurrentInCloseQueue]);

  const handleDiscardAllInQueue = useCallback(() => {
    const outcome = discardAllInCloseQueue();
    if (outcome === "close-app") {
      void destroyWindowNow();
    }
  }, [destroyWindowNow, discardAllInCloseQueue]);

  // Native Tauri drag-and-drop for opening one or more image files
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let active = true;

    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (!active) return;
        if (event.payload.type === "drop" && event.payload.paths.length > 0) {
          void openImagePaths(event.payload.paths);
        }
      })
      .then((fn) => {
        if (active) {
          unlisten = fn;
        } else {
          fn();
        }
      })
      .catch(() => {
        // Running outside Tauri webview
      });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [openImagePaths]);

  // Global shortcuts: Ctrl+O, Ctrl+E, Ctrl+Shift+E, Ctrl+R, Ctrl+Z, Ctrl+Y, Ctrl+A, Ctrl+,, F1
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
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (e.key === "F5") {
        e.preventDefault();
        return;
      }
      if (e.key === "F1") {
        e.preventDefault();
        setShortcutsModalOpen(true);
        return;
      }
      if (mod && key === ",") {
        e.preventDefault();
        setPreferencesModalOpen(true);
        return;
      }
      if (mod && key === "r") {
        e.preventDefault();
        if (!e.shiftKey && !isAnyModalOpen(useEditorStore.getState())) {
          void handleRepeatLastCrop();
        }
        return;
      }
      if (!import.meta.env.DEV && e.key === "F12") {
        e.preventDefault();
        return;
      }

      if (!mod) return;
      if (isAnyModalOpen(useEditorStore.getState())) return;

      if (key === "z" && !isInputFocused(e.target)) {
        e.preventDefault();
        if (e.shiftKey) {
          useEditorStore.getState().redo();
        } else {
          useEditorStore.getState().undo();
        }
        return;
      }
      if (key === "y" && !isInputFocused(e.target)) {
        e.preventDefault();
        useEditorStore.getState().redo();
        return;
      }

      if (key === "e" && e.shiftKey) {
        e.preventDefault();
        void executeExport("active");
      } else if (key === "e") {
        e.preventDefault();
        openExportModal("active");
      } else if (key === "o") {
        e.preventDefault();
        void handleOpenImagesDialog();
      } else if (key === "v" && !isInputFocused(e.target)) {
        e.preventDefault();
        void handlePasteImage();
      } else if (key === "c" && !isInputFocused(e.target)) {
        e.preventDefault();
        void handleCopyCrop();
      } else if (key === "w" && !isInputFocused(e.target)) {
        e.preventDefault();
        handleCloseActiveImage();
      } else if (key === "a" && !isInputFocused(e.target)) {
        const state = useEditorStore.getState();
        if (!state.image) return;
        e.preventDefault();
        const size = getOrientedSize(
          state.image.width,
          state.image.height,
          state.rotation
        );
        state.setSelection(
          { x: 0, y: 0, width: size.width, height: size.height },
          true
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    executeExport,
    handleCloseActiveImage,
    handleCopyCrop,
    handleOpenImagesDialog,
    handlePasteImage,
    handleRepeatLastCrop,
    openExportModal,
    setPreferencesModalOpen,
    setShortcutsModalOpen,
  ]);

  return (
    <div className="app-shell">
      <MenuBar
        onOpenImages={handleOpenImagesDialog}
        onPasteImage={() => void handlePasteImage()}
        onCopyCrop={() => void handleCopyCrop()}
        onCloseActiveImage={handleCloseActiveImage}
        onOpenExportModal={() => openExportModal("active")}
        onQuickExport={() => void executeExport("active")}
        onRepeatLastCrop={() => void handleRepeatLastCrop()}
        onSaveAreaJson={handleSaveAreaJson}
        onLoadAreaJson={handleLoadAreaJson}
      />
      <ToolOptionsBar
        onOpenExportModal={() => openExportModal("active")}
        onOpenBatchExportModal={() => openExportModal("batch")}
      />
      <main ref={workspaceRef} className="workspace">
        <ToolRail />
        <div
          className="layout-splitter is-vertical"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize tool bar"
          onPointerDown={handleRailSplitterPointerDown}
        />
        <div ref={stageColumnRef} className="stage-column">
          <ImageCanvas onOpenImageDialog={handleOpenImagesDialog} />
          {images.length > 0 && (
            <div
              className="layout-splitter is-horizontal"
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize thumbnails"
              onPointerDown={handleThumbSplitterPointerDown}
            />
          )}
          <ThumbnailStrip onAddImages={handleOpenImagesDialog} />
        </div>
      </main>
      <StatusBar />

      <ExportModal
        onPickOutputDir={handlePickOutputDir}
        onConfirmExport={() => void executeExport()}
        onCancelExport={handleCancelExport}
      />

      <ConfirmCloseModal
        onExportCurrent={beginExportForCloseQueue}
        onDiscardCurrent={handleDiscardCurrentInQueue}
        onDiscardAll={handleDiscardAllInQueue}
      />

      <SavedAreasModal
        onApplySavedArea={handleApplySavedArea}
        onApplySavedAreaToAll={handleApplySavedAreaToAll}
        onSaveAreaJson={handleSaveAreaJson}
        onLoadAreaJson={handleLoadAreaJson}
      />

      <SizeMismatchModal onResolve={handleResolveSizeMismatch} />
      <PreferencesModal />
      <ShortcutsModal />

      {isExporting && !exportModalOpen && (
        <div className="export-progress-toast" role="status" aria-live="polite">
          <div className="export-progress-row">
            <span className="export-progress-label">
              {exportProgress?.cancelling
                ? tr("export.cancelling")
                : exportProgress && exportProgress.total > 1
                  ? tr("export.progressCount", {
                      current: Math.min(exportProgress.current, exportProgress.total),
                      total: exportProgress.total,
                    })
                  : tr("export.progressPreparing")}
            </span>
            <button
              type="button"
              className="btn-secondary-compact"
              onClick={handleCancelExport}
              disabled={Boolean(exportProgress?.cancelling)}
            >
              {exportProgress?.cancelling
                ? tr("export.cancelling")
                : tr("export.cancelExport")}
            </button>
          </div>
          <div className="export-progress-track">
            <div
              className={`export-progress-fill${
                !exportProgress || exportProgress.total <= 1 ? " is-indeterminate" : ""
              }`}
              style={
                exportProgress && exportProgress.total > 1
                  ? {
                      width: `${Math.min(
                        100,
                        Math.round((exportProgress.current / exportProgress.total) * 100)
                      )}%`,
                    }
                  : undefined
              }
            />
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast is-${toast.kind}`} role="status">
          <div className="toast-content">
            <div className="toast-title">{toast.title}</div>
            {toast.detail && <div className="toast-detail">{toast.detail}</div>}
          </div>
          <button
            type="button"
            className="toast-close"
            onClick={() => setToast(null)}
            aria-label={tr("toast.closeAria")}
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
