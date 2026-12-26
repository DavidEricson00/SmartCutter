import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  Folder,
  X,
} from "lucide-react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { doesRectFitSize, useEditorStore } from "../store/useEditorStore";
import { getOrientedSize, previewSanitizedFilename } from "../tools/rectangle/rectMath";
import { computeSpriteGridPreview } from "../tools/sprite/spriteMath";

interface ExportModalProps {
  onPickOutputDir: () => void;
  onConfirmExport: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  onPickOutputDir,
  onConfirmExport,
}) => {
  const isOpen = useEditorStore((s) => s.exportModalOpen);
  const mode = useEditorStore((s) => s.exportModalMode);
  const image = useEditorStore((s) => s.image);
  const images = useEditorStore((s) => s.images);
  const activeTool = useEditorStore((s) => s.activeTool);
  const rotation = useEditorStore((s) => s.rotation);
  const flipH = useEditorStore((s) => s.flipH);
  const flipV = useEditorStore((s) => s.flipV);
  const areas = useEditorStore((s) => s.areas);
  const selection = useEditorStore((s) => s.selection);
  const sprite = useEditorStore((s) => s.sprite);
  const spriteCount = useEditorStore((s) => s.spriteCount);
  const trim = useEditorStore((s) => s.trim);
  const trimPreviewBounds = useEditorStore((s) => s.trimPreviewBounds);
  const outputDir = useEditorStore((s) => s.outputDir);
  const outputName = useEditorStore((s) => s.outputName);
  const isExporting = useEditorStore((s) => s.isExporting);

  const closeExportModal = useEditorStore((s) => s.closeExportModal);
  const setOutputName = useEditorStore((s) => s.setOutputName);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const [previewIndex, setPreviewIndex] = useState(0);

  const isSelectionActive =
    activeTool === "rectangle" ||
    activeTool === "ellipse" ||
    activeTool === "lasso" ||
    activeTool === "wand" ||
    activeTool === "hand";

  const isMultiArea = mode !== "batch" && isSelectionActive && areas.length > 1;

  useEffect(() => {
    if (isOpen) {
      setPreviewIndex(0);
    }
  }, [isOpen, areas.length]);

  const safePreviewIndex =
    areas.length > 0 ? Math.min(previewIndex, areas.length - 1) : 0;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeExportModal();
        return;
      }
      if (!isMultiArea) return;
      const target = e.target as HTMLElement | null;
      if (target && target.tagName.toLowerCase() === "input") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setPreviewIndex((i) => (i > 0 ? i - 1 : areas.length - 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setPreviewIndex((i) => (i + 1) % areas.length);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [areas.length, closeExportModal, isMultiArea, isOpen]);

  const orientedSize = image
    ? getOrientedSize(image.width, image.height, rotation)
    : null;

  const spritePreview = useMemo(() => {
    if (!orientedSize || activeTool !== "sprite") return null;
    return computeSpriteGridPreview(orientedSize.width, orientedSize.height, sprite);
  }, [activeTool, orientedSize, sprite]);

  const cropAreaForPreview = useMemo(() => {
    if (mode === "batch") return selection;
    if (activeTool === "trim") return null;
    if (isMultiArea) return areas[safePreviewIndex] ?? null;
    if (isSelectionActive) return selection;
    return null;
  }, [activeTool, areas, isMultiArea, isSelectionActive, mode, safePreviewIndex, selection]);

  const cropRectForPreview = useMemo(() => {
    if (activeTool === "trim") return trimPreviewBounds;
    return cropAreaForPreview;
  }, [activeTool, cropAreaForPreview, trimPreviewBounds]);

  // Draw cropped preview on canvas (visual preview only; Rust does actual lossless export)
  useEffect(() => {
    if (!isOpen || !image || !orientedSize) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let cancelled = false;
    const img = new window.Image();
    img.onload = () => {
      if (cancelled) return;
      const boxW = 240;
      const boxH = 168;
      canvas.width = boxW;
      canvas.height = boxH;

      const off = document.createElement("canvas");
      off.width = orientedSize.width;
      off.height = orientedSize.height;
      const octx = off.getContext("2d");
      if (!octx) return;

      octx.save();
      octx.translate(flipH ? orientedSize.width : 0, flipV ? orientedSize.height : 0);
      octx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      if (rotation === 90) {
        octx.translate(image.height, 0);
        octx.rotate(Math.PI / 2);
      } else if (rotation === 180) {
        octx.translate(image.width, image.height);
        octx.rotate(Math.PI);
      } else if (rotation === 270) {
        octx.translate(0, image.width);
        octx.rotate((3 * Math.PI) / 2);
      }
      octx.drawImage(img, 0, 0);
      octx.restore();

      ctx.clearRect(0, 0, boxW, boxH);

      const srcRect =
        cropRectForPreview && doesRectFitSize(cropRectForPreview, orientedSize)
          ? cropRectForPreview
          : { x: 0, y: 0, width: orientedSize.width, height: orientedSize.height };

      const scale = Math.min(
        (boxW - 16) / srcRect.width,
        (boxH - 16) / srcRect.height
      );
      const drawW = Math.max(1, Math.round(srcRect.width * scale));
      const drawH = Math.max(1, Math.round(srcRect.height * scale));
      const dx = Math.floor((boxW - drawW) / 2);
      const dy = Math.floor((boxH - drawH) / 2);

      const cell = 8;
      for (let y = dy; y < dy + drawH; y += cell) {
        for (let x = dx; x < dx + drawW; x += cell) {
          const even =
            (Math.floor((x - dx) / cell) + Math.floor((y - dy) / cell)) % 2 === 0;
          ctx.fillStyle = even ? "#2c2c2c" : "#3a3a3a";
          ctx.fillRect(
            x,
            y,
            Math.min(cell, dx + drawW - x),
            Math.min(cell, dy + drawH - y)
          );
        }
      }

      ctx.imageSmoothingEnabled = scale < 2;
      ctx.save();
      // Visually clip preview to ellipse/polygon when single non-inverted shape
      if (
        cropAreaForPreview &&
        !cropAreaForPreview.inverted &&
        cropAreaForPreview.ops.length === 1
      ) {
        const sh = cropAreaForPreview.ops[0].shape;
        if (sh.kind === "ellipse") {
          ctx.beginPath();
          ctx.ellipse(
            dx + drawW / 2,
            dy + drawH / 2,
            Math.max(1, drawW / 2),
            Math.max(1, drawH / 2),
            0,
            0,
            Math.PI * 2
          );
          ctx.clip();
        } else if (sh.kind === "polygon" && sh.points.length >= 3) {
          ctx.beginPath();
          sh.points.forEach((p, idx) => {
            const px = dx + (p.x - srcRect.x) * scale;
            const py = dy + (p.y - srcRect.y) * scale;
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.closePath();
          ctx.clip();
        }
      }
      ctx.drawImage(
        off,
        srcRect.x,
        srcRect.y,
        srcRect.width,
        srcRect.height,
        dx,
        dy,
        drawW,
        drawH
      );
      ctx.restore();
    };
    img.src = convertFileSrc(image.path);
    return () => {
      cancelled = true;
    };
  }, [cropAreaForPreview, cropRectForPreview, flipH, flipV, image, isOpen, orientedSize, rotation]);

  if (!isOpen) return null;

  const isBatch = mode === "batch";
  const sanitizedBase = previewSanitizedFilename(
    outputName || image?.stem || "corte"
  );

  const batchAnalysis =
    isBatch && selection
      ? images.reduce(
          (acc, img) => {
            const size = getOrientedSize(img.width, img.height, rotation);
            if (doesRectFitSize(selection, size)) acc.valid += 1;
            else acc.skipped.push(img.fileName);
            return acc;
          },
          { valid: 0, skipped: [] as string[] }
        )
      : null;

  const singleRectOutOfBounds =
    !isBatch &&
    !isMultiArea &&
    isSelectionActive &&
    selection &&
    !selection.inverted &&
    orientedSize &&
    !doesRectFitSize(selection, orientedSize);

  const effectiveSpriteFiles =
    sprite.skipEmpty && spriteCount
      ? spriteCount.nonEmptyCells
      : spritePreview?.cells.length ?? 0;

  let title = "Exportar PNG";
  let summaryLine = "";
  let outputPreview = `${sanitizedBase}.png`;
  let exportButtonLabel = "Exportar";
  let canConfirm = false;

  if (isBatch) {
    title = `Exportar em todas (${images.length} imagens)`;
    summaryLine = selection
      ? `Área ${selection.width} × ${selection.height} px em (${selection.x}, ${selection.y})`
      : "Sem seleção";
    outputPreview = `${batchAnalysis?.valid ?? 0} arquivo(s) PNG`;
    exportButtonLabel =
      batchAnalysis && batchAnalysis.valid > 1
        ? `Exportar ${batchAnalysis.valid}`
        : "Exportar";
    canConfirm = Boolean(
      outputDir && selection && !isExporting && (batchAnalysis?.valid ?? 0) > 0
    );
  } else if (activeTool === "sprite") {
    title = "Exportar Sprite Sheet";
    summaryLine =
      spritePreview && !spritePreview.error
        ? `${effectiveSpriteFiles} arquivo(s), células ${spritePreview.cellWidth} × ${spritePreview.cellHeight} px`
        : spritePreview?.error ?? "Grade inválida";
    outputPreview = `${sanitizedBase}/${sanitizedBase}_001.png`;
    exportButtonLabel =
      effectiveSpriteFiles > 1 ? `Exportar ${effectiveSpriteFiles}` : "Exportar";
    canConfirm = Boolean(
      image &&
        outputDir &&
        !isExporting &&
        spritePreview &&
        !spritePreview.error &&
        effectiveSpriteFiles > 0
    );
  } else if (activeTool === "trim") {
    title = "Exportar Menor Área";
    summaryLine = trimPreviewBounds
      ? `${trimPreviewBounds.width} × ${trimPreviewBounds.height} px (em ${trimPreviewBounds.x}, ${trimPreviewBounds.y})`
      : "Nenhum pixel visível";
    outputPreview = `${sanitizedBase}.png${trim.saveJson ? ` + ${sanitizedBase}_posicoes.json` : ""}`;
    canConfirm = Boolean(image && outputDir && !isExporting && trimPreviewBounds);
  } else if (isMultiArea) {
    const activePreviewArea = areas[safePreviewIndex];
    const areaNum = safePreviewIndex + 1;
    title = `Exportar ${areas.length} recortes PNG`;
    summaryLine = activePreviewArea
      ? `Área ${areaNum}: ${activePreviewArea.width} × ${activePreviewArea.height} px (em ${activePreviewArea.x}, ${activePreviewArea.y})`
      : "";
    outputPreview = `${sanitizedBase}_${String(areaNum).padStart(3, "0")}.png`;
    exportButtonLabel = `Exportar ${areas.length}`;
    canConfirm = Boolean(image && outputDir && !isExporting);
  } else {
    title = "Exportar Recorte PNG";
    summaryLine = selection
      ? `${selection.width} × ${selection.height} px (em ${selection.x}, ${selection.y})`
      : "Desenhe uma seleção antes de exportar";
    canConfirm = Boolean(
      image && selection && !singleRectOutOfBounds && outputDir && !isExporting
    );
  }

  return (
    <div className="modal-backdrop" onMouseDown={closeExportModal}>
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="export-modal-title">{title}</h2>
          <button
            type="button"
            className="modal-close"
            onClick={closeExportModal}
            aria-label="Fechar"
          >
            <X size={15} />
          </button>
        </div>

        <div className="modal-body">
          <div className="modal-preview-box">
            <canvas ref={previewCanvasRef} className="modal-preview-canvas" />

            {isMultiArea && (
              <div className="carousel-bar">
                <button
                  type="button"
                  className="carousel-btn"
                  onClick={() =>
                    setPreviewIndex((i) => (i > 0 ? i - 1 : areas.length - 1))
                  }
                  title="Recorte anterior"
                  aria-label="Recorte anterior"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="carousel-counter">
                  {safePreviewIndex + 1} de {areas.length}
                </span>
                <button
                  type="button"
                  className="carousel-btn"
                  onClick={() => setPreviewIndex((i) => (i + 1) % areas.length)}
                  title="Próximo recorte"
                  aria-label="Próximo recorte"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}

            <div className="modal-preview-meta">
              <div className="modal-summary-line">{summaryLine}</div>
              <div className="modal-output-preview" title={outputPreview}>
                {outputPreview}
              </div>
            </div>
          </div>

          <div className="modal-fields">
            <div className="panel-field">
              <label htmlFor="modal-output-dir">Pasta de destino</label>
              <div className="folder-row">
                <input
                  id="modal-output-dir"
                  type="text"
                  readOnly
                  value={outputDir}
                  placeholder="Escolha uma pasta..."
                  title={outputDir}
                />
                <button
                  type="button"
                  className="btn-icon-square"
                  onClick={onPickOutputDir}
                  title="Escolher pasta"
                >
                  <Folder size={14} />
                </button>
              </div>
            </div>

            {!isBatch && (
              <div className="panel-field">
                <label htmlFor="modal-output-name">
                  {activeTool === "sprite"
                    ? "Subpasta e prefixo"
                    : isMultiArea
                      ? "Prefixo dos arquivos"
                      : "Nome do arquivo"}
                </label>
                <input
                  id="modal-output-name"
                  type="text"
                  value={outputName}
                  placeholder="nome_do_corte"
                  onChange={(e) => setOutputName(e.target.value)}
                />
              </div>
            )}

            {singleRectOutOfBounds && (
              <div className="panel-alert is-warning">
                <AlertTriangle size={13} />
                <span>A área selecionada ultrapassa os limites da imagem atual.</span>
              </div>
            )}

            {isBatch && batchAnalysis && batchAnalysis.skipped.length > 0 && (
              <div className="panel-alert is-warning">
                <AlertTriangle size={13} />
                <span>
                  {batchAnalysis.skipped.length} imagem(ns) serão ignoradas por serem menores que a área:{" "}
                  {batchAnalysis.skipped.join(", ")}.
                </span>
              </div>
            )}

            {activeTool === "sprite" &&
              spritePreview &&
              !spritePreview.error &&
              !spritePreview.isExact && (
                <div className="panel-alert is-warning">
                  <AlertTriangle size={13} />
                  <span>
                    A imagem não divide exatamente (sobra {spritePreview.remainderX}×
                    {spritePreview.remainderY} px).
                  </span>
                </div>
              )}
          </div>
        </div>

        <div className="modal-footer">
          <span className="modal-shortcut-hint">
            Ctrl+Shift+E exporta direto com as últimas opções
          </span>
          <div className="modal-footer-actions">
            <button
              type="button"
              className="btn-secondary-compact"
              onClick={closeExportModal}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn-export-primary btn-modal-export"
              disabled={!canConfirm}
              onClick={onConfirmExport}
            >
              <Download size={14} />
              <span>{isExporting ? "Exportando..." : exportButtonLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
