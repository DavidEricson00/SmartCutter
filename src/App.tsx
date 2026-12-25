import { useCallback, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import { X } from "lucide-react";
import { ImageCanvas } from "./canvas/ImageCanvas";
import { ConfirmCloseModal } from "./panels/ConfirmCloseModal";
import { ExportModal } from "./panels/ExportModal";
import { MenuBar } from "./panels/MenuBar";
import { StatusBar } from "./panels/StatusBar";
import { ThumbnailStrip } from "./panels/ThumbnailStrip";
import { ToolOptionsBar } from "./panels/ToolOptionsBar";
import { ToolRail } from "./panels/ToolRail";
import {
  doesRectFitSize,
  ExportResult,
  ImageInfo,
  SpriteCellCount,
  TrimBounds,
  useEditorStore,
} from "./store/useEditorStore";
import { getOrientedSize } from "./tools/rectangle/rectMath";
import "./App.css";

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "bmp", "tif", "tiff", "gif"];

interface SpriteExportResult {
  outputSubfolder: string;
  exportedFiles: string[];
  exportedCount: number;
  skippedCount: number;
  columns: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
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
}

interface SavedAreaJson {
  x: number;
  y: number;
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
}

function App() {
  const image = useEditorStore((s) => s.image);
  const activeTool = useEditorStore((s) => s.activeTool);
  const rotation = useEditorStore((s) => s.rotation);
  const flipH = useEditorStore((s) => s.flipH);
  const flipV = useEditorStore((s) => s.flipV);
  const sprite = useEditorStore((s) => s.sprite);
  const alphaThreshold = useEditorStore((s) => s.trim.alphaThreshold);
  const trimMargin = useEditorStore((s) => s.trim.margin);
  const toast = useEditorStore((s) => s.toast);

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
  const setSelection = useEditorStore((s) => s.setSelection);
  const setKeepArea = useEditorStore((s) => s.setKeepArea);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const setSpriteCount = useEditorStore((s) => s.setSpriteCount);
  const setSpriteCountLoading = useEditorStore((s) => s.setSpriteCountLoading);
  const setTrimPreviewBounds = useEditorStore((s) => s.setTrimPreviewBounds);
  const setTrimPreviewLoading = useEditorStore((s) => s.setTrimPreviewLoading);
  const openExportModal = useEditorStore((s) => s.openExportModal);
  const closeExportModal = useEditorStore((s) => s.closeExportModal);
  const setExporting = useEditorStore((s) => s.setExporting);
  const setToast = useEditorStore((s) => s.setToast);

  const allowWindowCloseRef = useRef(false);

  const destroyWindowNow = useCallback(async () => {
    allowWindowCloseRef.current = true;
    try {
      await getCurrentWindow().destroy();
    } catch (err) {
      allowWindowCloseRef.current = false;
      setToast({
        kind: "error",
        title: "Não foi possível fechar a janela",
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

  // Auto-dismiss success toasts after 4.5s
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
          errors.push(String(err));
        }
      }

      if (loaded.length > 0) {
        addImages(loaded);
      }
      if (errors.length > 0) {
        setToast({
          kind: "error",
          title: "Não foi possível abrir alguns arquivos",
          detail: errors[0],
        });
      }
    },
    [addImages, setToast]
  );

  const handleOpenImagesDialog = useCallback(async () => {
    try {
      const selected = await open({
        multiple: true,
        filters: [{ name: "Imagens", extensions: IMAGE_EXTENSIONS }],
      });
      if (Array.isArray(selected) && selected.length > 0) {
        await openImagePaths(selected);
      }
    } catch (err) {
      setToast({
        kind: "error",
        title: "Erro ao abrir seletor de arquivos",
        detail: String(err),
      });
    }
  }, [openImagePaths, setToast]);

  const handlePickOutputDir = useCallback(async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
      });
      if (typeof selected === "string" && selected.length > 0) {
        setOutputDir(selected);
      }
    } catch (err) {
      setToast({
        kind: "error",
        title: "Erro ao selecionar pasta",
        detail: String(err),
      });
    }
  }, [setOutputDir, setToast]);

  const handleSaveAreaJson = useCallback(async () => {
    const state = useEditorStore.getState();
    if (!state.image || !state.selection) {
      setToast({
        kind: "warning",
        title: "Nenhuma seleção para salvar",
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
          x: state.selection.x,
          y: state.selection.y,
          width: state.selection.width,
          height: state.selection.height,
          sourceWidth: oriented.width,
          sourceHeight: oriented.height,
        },
      });
      setToast({
        kind: "success",
        title: "Área salva em JSON",
        detail: `${state.selection.width}×${state.selection.height} em (${state.selection.x}, ${state.selection.y})`,
      });
    } catch (err) {
      setToast({
        kind: "error",
        title: "Erro ao salvar área",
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

      const area = await invoke<SavedAreaJson>("load_area_json", {
        path: selected,
      });
      setActiveTool("rectangle");
      setKeepArea(true);
      setSelection({
        x: area.x,
        y: area.y,
        width: area.width,
        height: area.height,
      });

      const state = useEditorStore.getState();
      if (state.image) {
        const oriented = getOrientedSize(
          state.image.width,
          state.image.height,
          state.rotation
        );
        if (!doesRectFitSize(area, oriented)) {
          setToast({
            kind: "warning",
            title: "Área carregada não cabe nesta imagem",
            detail: `Área ${area.width}×${area.height} em (${area.x}, ${area.y}). Origem: ${area.sourceWidth}×${area.sourceHeight}.`,
          });
          return;
        }
      }
      setToast({
        kind: "success",
        title: "Área carregada",
        detail: `${area.width}×${area.height} em (${area.x}, ${area.y}). Origem: ${area.sourceWidth}×${area.sourceHeight}.`,
      });
    } catch (err) {
      setToast({
        kind: "error",
        title: "Erro ao carregar área JSON",
        detail: String(err),
      });
    }
  }, [setActiveTool, setKeepArea, setSelection, setToast]);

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
            title: "Erro ao calcular menor área",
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
    }, 120);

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

  const executeExport = useCallback(
    async (modeOverride?: "active" | "batch") => {
      const state = useEditorStore.getState();
      const mode = modeOverride ?? state.exportModalMode;

      if (!state.outputDir) {
        openExportModal(mode);
        setToast({
          kind: "warning",
          title: "Escolha uma pasta de destino para exportar",
        });
        return;
      }

      try {
        setExporting(true);

        if (mode === "batch") {
          if (!state.selection || state.images.length === 0) {
            setToast({
              kind: "warning",
              title: "Desenhe uma seleção antes de exportar em todas",
            });
            return;
          }
          const res = await invoke<BatchCropResult>("export_batch_crop_png", {
            recipe: {
              sourcePaths: state.images.map((i) => i.path),
              outputDir: state.outputDir,
              rotation: state.rotation,
              flipH: state.flipH,
              flipV: state.flipV,
              x: state.selection.x,
              y: state.selection.y,
              width: state.selection.width,
              height: state.selection.height,
            },
          });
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
              title: `${res.exportedFiles.length} exportada(s), ${res.skipped.length} ignorada(s)`,
              detail: res.skipped.map((s) => `${s.fileName}: ${s.reason}`).join("; "),
            });
          } else {
            setToast({
              kind: "success",
              title: `${res.exportedFiles.length} imagens exportadas`,
              detail: `Área ${state.selection.width}×${state.selection.height} px aplicada em todas`,
            });
          }
          return;
        }

        if (state.activeTool === "sprite") {
          if (!state.image) return;
          const res = await invoke<SpriteExportResult>("export_sprite_sheet", {
            recipe: {
              sourcePath: state.image.path,
              outputDir: state.outputDir,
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
            },
          });
          const folderName =
            res.outputSubfolder.split(/[/\\]/).pop() ?? res.outputSubfolder;
          markExported([state.image.path]);
          closeExportModal();
          setToast({
            kind: "success",
            title: `${res.exportedCount} sprites salvos em ${folderName}/`,
            detail: `${res.cellWidth}×${res.cellHeight} px${
              res.skippedCount > 0 ? `, ${res.skippedCount} vazias ignoradas` : ""
            }`,
          });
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
              outputDir: state.outputDir,
              outputName: state.outputName.trim() || state.image.stem,
              rotation: state.rotation,
              flipH: state.flipH,
              flipV: state.flipV,
              alphaThreshold: state.trim.alphaThreshold,
              margin: state.trim.margin,
              saveJson: state.trim.saveJson,
            },
          });
          markExported([state.image.path]);
          closeExportModal();
          setToast({
            kind: "success",
            title: `Exportado: ${res.fileName}`,
            detail: `Menor área ${res.bounds.width}×${res.bounds.height} px${
              res.jsonPath ? " + JSON" : ""
            }`,
          });
          if (state.closeQueue?.awaitingExport) {
            if (completeExportForCloseQueue() === "close-app") {
              await destroyWindowNow();
            }
          }
          return;
        }

        // Rectangle crop
        if (!state.image || !state.selection) {
          setToast({
            kind: "warning",
            title: "Desenhe uma seleção antes de exportar",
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
            title: "Área fora dos limites da imagem",
            detail: `Imagem ${oriented.width}×${oriented.height}, área ${state.selection.width}×${state.selection.height} em (${state.selection.x}, ${state.selection.y})`,
          });
          return;
        }
        const res = await invoke<ExportResult>("export_crop_png", {
          recipe: {
            sourcePath: state.image.path,
            outputDir: state.outputDir,
            outputName: state.outputName.trim() || state.image.stem,
            rotation: state.rotation,
            flipH: state.flipH,
            flipV: state.flipV,
            x: state.selection.x,
            y: state.selection.y,
            width: state.selection.width,
            height: state.selection.height,
          },
        });
        markExported([state.image.path]);
        closeExportModal();
        setToast({
          kind: "success",
          title: `Exportado: ${res.fileName}`,
          detail: `${res.width}×${res.height} px, PNG sem perda`,
        });
        if (state.closeQueue?.awaitingExport) {
          if (completeExportForCloseQueue() === "close-app") {
            await destroyWindowNow();
          }
        }
      } catch (err) {
        setToast({
          kind: "error",
          title: "Erro ao exportar",
          detail: String(err),
        });
      } finally {
        setExporting(false);
      }
    },
    [
      closeExportModal,
      completeExportForCloseQueue,
      destroyWindowNow,
      markExported,
      openExportModal,
      setExporting,
      setToast,
    ]
  );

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

  // Global shortcuts: Ctrl+O, Ctrl+E (modal), Ctrl+Shift+E (quick export), Ctrl+A (select all)
  useEffect(() => {
    const isInputFocused = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return tag === "input" || tag === "textarea" || tag === "select";
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // Block browser reload shortcuts; allow DevTools shortcut only in dev
      if (e.key === "F5" || (mod && key === "r")) {
        e.preventDefault();
        return;
      }
      if (!import.meta.env.DEV && (e.key === "F12" || (mod && e.shiftKey && key === "i"))) {
        e.preventDefault();
        return;
      }

      if (!mod) return;

      if (key === "e" && e.shiftKey) {
        e.preventDefault();
        void executeExport("active");
      } else if (key === "e") {
        e.preventDefault();
        openExportModal("active");
      } else if (key === "o") {
        e.preventDefault();
        void handleOpenImagesDialog();
      } else if (key === "a" && !isInputFocused(e.target)) {
        const state = useEditorStore.getState();
        if (!state.image) return;
        e.preventDefault();
        const size = getOrientedSize(
          state.image.width,
          state.image.height,
          state.rotation
        );
        state.setSelection({ x: 0, y: 0, width: size.width, height: size.height });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [executeExport, handleOpenImagesDialog, openExportModal]);

  return (
    <div className="app-shell">
      <MenuBar
        onOpenImages={handleOpenImagesDialog}
        onOpenExportModal={() => openExportModal("active")}
        onQuickExport={() => void executeExport("active")}
        onSaveAreaJson={handleSaveAreaJson}
        onLoadAreaJson={handleLoadAreaJson}
      />
      <ToolOptionsBar
        onOpenExportModal={() => openExportModal("active")}
        onOpenBatchExportModal={() => openExportModal("batch")}
        onSaveAreaJson={handleSaveAreaJson}
        onLoadAreaJson={handleLoadAreaJson}
      />
      <main className="workspace">
        <ToolRail />
        <div className="stage-column">
          <ImageCanvas onOpenImageDialog={handleOpenImagesDialog} />
          <ThumbnailStrip onAddImages={handleOpenImagesDialog} />
        </div>
      </main>
      <StatusBar />

      <ExportModal
        onPickOutputDir={handlePickOutputDir}
        onConfirmExport={() => void executeExport()}
      />

      <ConfirmCloseModal
        onExportCurrent={beginExportForCloseQueue}
        onDiscardCurrent={handleDiscardCurrentInQueue}
        onDiscardAll={handleDiscardAllInQueue}
      />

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
            aria-label="Fechar aviso"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
