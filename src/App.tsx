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
import { SavedAreasModal } from "./panels/SavedAreasModal";
import { SizeMismatchModal } from "./panels/SizeMismatchModal";
import { StatusBar } from "./panels/StatusBar";
import { ThumbnailStrip } from "./panels/ThumbnailStrip";
import { ToolOptionsBar } from "./panels/ToolOptionsBar";
import { ToolRail } from "./panels/ToolRail";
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

interface MultiCropResult {
  exportedFiles: string[];
  skipped: string[];
}

interface LoadedAreaJson {
  areas: Rect[];
  sourceWidth: number;
  sourceHeight: number;
  ignoredUnsupportedCount: number;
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
  const toast = useEditorStore((s) => s.toast);

  const setToolRailWidth = useEditorStore((s) => s.setToolRailWidth);
  const setThumbStripHeight = useEditorStore((s) => s.setThumbStripHeight);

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
  const setExporting = useEditorStore((s) => s.setExporting);
  const setToast = useEditorStore((s) => s.setToast);

  const allowWindowCloseRef = useRef(false);
  const workspaceRef = useRef<HTMLElement>(null);
  const stageColumnRef = useRef<HTMLDivElement>(null);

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
              ? "Não foi possível abrir 1 arquivo"
              : `Não foi possível abrir ${errors.length} arquivos`,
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
        filters: [{ name: "Imagens", extensions: IMAGE_EXTENSIONS }],
      });
      if (Array.isArray(selected) && selected.length > 0) {
        await openImagePaths(selected);
      } else if (typeof selected === "string" && (selected as string).length > 0) {
        await openImagePaths([selected]);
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
    if (!state.image || state.areas.length === 0) {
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
          areas: state.areas,
          sourceWidth: oriented.width,
          sourceHeight: oriented.height,
        },
      });
      setToast({
        kind: "success",
        title: "Área salva em JSON",
        detail:
          state.areas.length === 1
            ? `${state.areas[0].width}×${state.areas[0].height} em (${state.areas[0].x}, ${state.areas[0].y})`
            : `${state.areas.length} áreas salvas`,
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
              title: "Algumas áreas com formas removidas foram ignoradas",
              detail: `${loaded.ignoredUnsupportedCount} área(s) incompatível(is) descartada(s).`,
            });
          }
          return;
        }
      }

      setAreas(loaded.areas, 0);
      if (loaded.ignoredUnsupportedCount > 0) {
        setToast({
          kind: "warning",
          title: "Área carregada com ressalvas",
          detail: `${loaded.ignoredUnsupportedCount} área(s) com formas removidas foram ignoradas.`,
        });
      } else {
        setToast({
          kind: "success",
          title: "Área carregada",
          detail:
            loaded.areas.length === 1
              ? `${loaded.areas[0].width}×${loaded.areas[0].height} em (${loaded.areas[0].x}, ${loaded.areas[0].y})`
              : `${loaded.areas.length} áreas carregadas`,
        });
      }
    } catch (err) {
      setToast({
        kind: "error",
        title: "Erro ao carregar área JSON",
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
          const res = await invoke<BatchCropResult>("export_batch_items_png", {
            recipe: {
              outputDir: state.outputDir,
              rotation: 0,
              flipH: false,
              flipV: false,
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
          setLastCropAction({ kind: "sprite", settings: { ...state.sprite } });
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
          setLastCropAction({ kind: "trim", settings: { ...state.trim } });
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

        // Multi-area crop (2+ numbered areas)
        if (state.image && state.areas.length > 1) {
          const res = await invoke<MultiCropResult>("export_multi_crop_png", {
            recipe: {
              sourcePath: state.image.path,
              outputDir: state.outputDir,
              outputName: state.outputName.trim() || state.image.stem,
              rotation: state.rotation,
              flipH: state.flipH,
              flipV: state.flipV,
              areas: state.areas,
            },
          });
          markExported([state.image.path]);
          setLastCropAction({
            kind: "rect",
            areas: state.areas.map((a) => ({ ...a })),
          });
          closeExportModal();
          if (res.skipped.length > 0) {
            setToast({
              kind: "warning",
              title: `${res.exportedFiles.length} recortes exportados, ${res.skipped.length} ignorados`,
              detail: res.skipped.join("; "),
            });
          } else {
            setToast({
              kind: "success",
              title: `${res.exportedFiles.length} recortes exportados`,
              detail: "PNG sem perda",
            });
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
        setLastCropAction({
          kind: "rect",
          areas: [{ ...state.selection }],
        });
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
      setLastCropAction,
      setToast,
    ]
  );

  const exportBatchItems = useCallback(
    async (items: Array<{ sourcePath: string; area: Rect; areaIndex?: number }>) => {
      const state = useEditorStore.getState();
      if (!state.outputDir) {
        setToast({
          kind: "warning",
          title: "Escolha uma pasta de destino antes de exportar",
        });
        openExportModal("active");
        return;
      }
      try {
        setExporting(true);
        const res = await invoke<BatchCropResult>("export_batch_items_png", {
          recipe: {
            outputDir: state.outputDir,
            rotation: 0,
            flipH: false,
            flipV: false,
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
        const skippedPaths = new Set(res.skipped.map((s) => s.sourcePath));
        markExported(
          items.map((i) => i.sourcePath).filter((p) => !skippedPaths.has(p))
        );
        if (res.skipped.length > 0) {
          setToast({
            kind: "warning",
            title: `${res.exportedFiles.length} exportado(s), ${res.skipped.length} ignorado(s)`,
            detail: res.skipped.map((s) => `${s.fileName}: ${s.reason}`).join("; "),
          });
        } else {
          setToast({
            kind: "success",
            title: `${res.exportedFiles.length} arquivos exportados`,
            detail: "Área salva aplicada em todas",
          });
        }
      } catch (err) {
        setToast({
          kind: "error",
          title: "Erro ao exportar lote",
          detail: String(err),
        });
      } finally {
        setExporting(false);
      }
    },
    [markExported, openExportModal, setExporting, setToast]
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
        title: "Nenhum corte anterior para repetir",
      });
      return;
    }
    if (!state.image) {
      setToast({
        kind: "warning",
        title: "Abra uma imagem primeiro",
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

  // Global shortcuts: Ctrl+O, Ctrl+E, Ctrl+Shift+E, Ctrl+R, Ctrl+Z, Ctrl+Y, Ctrl+A
  useEffect(() => {
    const isInputFocused = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return tag === "input" || tag === "textarea" || tag === "select";
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (e.key === "F5") {
        e.preventDefault();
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
  }, [executeExport, handleOpenImagesDialog, handleRepeatLastCrop, openExportModal]);

  return (
    <div className="app-shell">
      <MenuBar
        onOpenImages={handleOpenImagesDialog}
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
          aria-label="Redimensionar barra de ferramentas"
          onPointerDown={handleRailSplitterPointerDown}
        />
        <div ref={stageColumnRef} className="stage-column">
          <ImageCanvas onOpenImageDialog={handleOpenImagesDialog} />
          {images.length > 0 && (
            <div
              className="layout-splitter is-horizontal"
              role="separator"
              aria-orientation="horizontal"
              aria-label="Redimensionar faixa de miniaturas"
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
