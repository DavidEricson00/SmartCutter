import { useCallback, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import { ImageCanvas } from "./canvas/ImageCanvas";
import { SidebarPanel } from "./panels/SidebarPanel";
import { StatusBar } from "./panels/StatusBar";
import { ToolOptionsBar } from "./panels/ToolOptionsBar";
import { ToolRail } from "./panels/ToolRail";
import { TopToolbar } from "./panels/TopToolbar";
import {
  ExportResult,
  ImageInfo,
  TrimBounds,
  useEditorStore,
} from "./store/useEditorStore";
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

interface CommonBoxExportResult {
  commonBounds: TrimBounds;
  exportedFiles: string[];
  jsonPath: string | null;
}

function App() {
  const image = useEditorStore((s) => s.image);
  const activeTool = useEditorStore((s) => s.activeTool);
  const rotation = useEditorStore((s) => s.rotation);
  const flipH = useEditorStore((s) => s.flipH);
  const flipV = useEditorStore((s) => s.flipV);
  const alphaThreshold = useEditorStore((s) => s.trim.alphaThreshold);
  const trimMargin = useEditorStore((s) => s.trim.margin);

  const setImage = useEditorStore((s) => s.setImage);
  const setOutputDir = useEditorStore((s) => s.setOutputDir);
  const updateTrim = useEditorStore((s) => s.updateTrim);
  const setTrimPreviewBounds = useEditorStore((s) => s.setTrimPreviewBounds);
  const setTrimPreviewLoading = useEditorStore((s) => s.setTrimPreviewLoading);
  const setExporting = useEditorStore((s) => s.setExporting);
  const setLastFeedback = useEditorStore((s) => s.setLastFeedback);
  const setError = useEditorStore((s) => s.setError);

  const openImagePath = useCallback(
    async (path: string) => {
      try {
        setError(null);
        const info = await invoke<ImageInfo>("inspect_image", { path });
        setImage(info);
      } catch (err) {
        setError(String(err));
      }
    },
    [setError, setImage]
  );

  const handleOpenImageDialog = useCallback(async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: "Imagens", extensions: IMAGE_EXTENSIONS }],
      });
      if (typeof selected === "string" && selected.length > 0) {
        await openImagePath(selected);
      }
    } catch (err) {
      setError(`Não foi possível abrir o seletor de arquivos: ${String(err)}`);
    }
  }, [openImagePath, setError]);

  const handlePickOutputDir = useCallback(async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
      });
      if (typeof selected === "string" && selected.length > 0) {
        setOutputDir(selected);
        setError(null);
      }
    } catch (err) {
      setError(`Não foi possível selecionar a pasta: ${String(err)}`);
    }
  }, [setError, setOutputDir]);

  const handlePickCommonBoxFiles = useCallback(async () => {
    try {
      const selected = await open({
        multiple: true,
        filters: [{ name: "Imagens", extensions: IMAGE_EXTENSIONS }],
      });
      if (Array.isArray(selected) && selected.length > 0) {
        updateTrim({ commonBoxFiles: selected });
        setError(null);
      }
    } catch (err) {
      setError(`Não foi possível selecionar as imagens: ${String(err)}`);
    }
  }, [setError, updateTrim]);

  // Live preview of tight bounds when Trim tool is active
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
          setError(String(err));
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
    setError,
    setTrimPreviewBounds,
    setTrimPreviewLoading,
    trimMargin,
  ]);

  const handleExportCurrent = useCallback(async () => {
    const state = useEditorStore.getState();
    if (!state.outputDir) {
      setError("Escolha uma pasta de destino antes de exportar.");
      return;
    }

    try {
      setExporting(true);
      setError(null);

      if (state.activeTool === "sprite") {
        if (!state.image) {
          setError("Abra uma imagem antes de exportar a sprite sheet.");
          return;
        }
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
        const folderName = res.outputSubfolder.split(/[/\\]/).pop() ?? res.outputSubfolder;
        setLastFeedback({
          title: `${res.exportedCount} sprites em ${folderName}/`,
          detail: `${res.cellWidth} × ${res.cellHeight} px${
            res.skippedCount > 0 ? `, ${res.skippedCount} vazias ignoradas` : ""
          }`,
          path: res.outputSubfolder,
        });
        return;
      }

      if (state.activeTool === "trim" && state.trim.commonBoxFiles.length > 0) {
        const res = await invoke<CommonBoxExportResult>("export_common_box", {
          recipe: {
            sourcePaths: state.trim.commonBoxFiles,
            outputDir: state.outputDir,
            alphaThreshold: state.trim.alphaThreshold,
            margin: state.trim.margin,
            saveJson: state.trim.saveJson,
            rotation: state.rotation,
            flipH: state.flipH,
            flipV: state.flipV,
          },
        });
        setLastFeedback({
          title: `${res.exportedFiles.length} imagens alinhadas`,
          detail: `Caixa comum ${res.commonBounds.width} × ${res.commonBounds.height} px${
            res.jsonPath ? " + JSON" : ""
          }`,
          path: res.jsonPath ?? res.exportedFiles[0] ?? state.outputDir,
        });
        return;
      }

      if (state.activeTool === "trim") {
        if (!state.image) {
          setError("Abra uma imagem antes de exportar a menor área.");
          return;
        }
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
        setLastFeedback({
          title: res.fileName,
          detail: `Menor área ${res.bounds.width} × ${res.bounds.height} px${
            res.jsonPath ? " + JSON" : ""
          }`,
          path: res.outputPath,
        });
        return;
      }

      // Default: Rectangle crop
      if (!state.image || !state.selection) {
        setError("Abra uma imagem e desenhe uma seleção antes de exportar.");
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
      setLastFeedback({
        title: res.fileName,
        detail: `${res.width} × ${res.height} px, PNG sem perda`,
        path: res.outputPath,
      });
    } catch (err) {
      setError(String(err));
    } finally {
      setExporting(false);
    }
  }, [setError, setExporting, setLastFeedback]);

  // Native Tauri drag-and-drop for opening image files
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let active = true;

    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (!active) return;
        if (event.payload.type === "drop" && event.payload.paths.length > 0) {
          const firstPath = event.payload.paths[0];
          void openImagePath(firstPath);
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
  }, [openImagePath]);

  // Global shortcuts: Ctrl+O (open), Ctrl+E (export)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "e") {
        e.preventDefault();
        void handleExportCurrent();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        void handleOpenImageDialog();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleExportCurrent, handleOpenImageDialog]);

  return (
    <div className="app-shell">
      <TopToolbar onOpenImage={handleOpenImageDialog} />
      <ToolOptionsBar onPickCommonBoxFiles={handlePickCommonBoxFiles} />
      <main className="workspace">
        <ToolRail />
        <ImageCanvas onOpenImageDialog={handleOpenImageDialog} />
        <SidebarPanel
          onPickOutputDir={handlePickOutputDir}
          onExportCurrent={handleExportCurrent}
          onPickCommonBoxFiles={handlePickCommonBoxFiles}
        />
      </main>
      <StatusBar />
    </div>
  );
}

export default App;
