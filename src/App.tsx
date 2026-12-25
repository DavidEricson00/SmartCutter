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
import { ExportResult, ImageInfo, useEditorStore } from "./store/useEditorStore";
import "./App.css";

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "bmp", "tif", "tiff", "gif"];

function App() {
  const setImage = useEditorStore((s) => s.setImage);
  const setOutputDir = useEditorStore((s) => s.setOutputDir);
  const setExporting = useEditorStore((s) => s.setExporting);
  const setLastExport = useEditorStore((s) => s.setLastExport);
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
        filters: [
          {
            name: "Imagens",
            extensions: IMAGE_EXTENSIONS,
          },
        ],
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

  const handleExportPng = useCallback(async () => {
    const state = useEditorStore.getState();
    if (!state.image || !state.selection) {
      setError("Abra uma imagem e desenhe uma seleção antes de exportar.");
      return;
    }
    if (!state.outputDir) {
      setError("Escolha uma pasta de destino antes de exportar.");
      return;
    }

    try {
      setExporting(true);
      setError(null);
      const result = await invoke<ExportResult>("export_crop_png", {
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
      setLastExport(result);
    } catch (err) {
      setError(String(err));
    } finally {
      setExporting(false);
    }
  }, [setError, setExporting, setLastExport]);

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
        void handleExportPng();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        void handleOpenImageDialog();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleExportPng, handleOpenImageDialog]);

  return (
    <div className="app-shell">
      <TopToolbar onOpenImage={handleOpenImageDialog} />
      <ToolOptionsBar />
      <main className="workspace">
        <ToolRail />
        <ImageCanvas onOpenImageDialog={handleOpenImageDialog} />
        <SidebarPanel
          onPickOutputDir={handlePickOutputDir}
          onExportPng={handleExportPng}
        />
      </main>
      <StatusBar />
    </div>
  );
}

export default App;
