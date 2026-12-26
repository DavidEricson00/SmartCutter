import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  Folder,
  X,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { Select } from "../components/Select";
import { useT } from "../i18n";
import {
  getFormatExtension,
  MAX_JPEG_QUALITY,
  MIN_JPEG_QUALITY,
  OutputFormat,
  renderNamePreview,
  resolveEffectiveOutputDir,
} from "../store/preferences";
import { doesRectFitSize, useEditorStore } from "../store/useEditorStore";
import { getOrientedSize, Rect } from "../tools/rectangle/rectMath";
import {
  computeSpriteGridPreview,
  MAX_SAFE_SPRITE_CELLS,
} from "../tools/sprite/spriteMath";

interface ExportModalProps {
  onPickOutputDir: () => void;
  onConfirmExport: () => void;
  onCancelExport: () => void;
}

interface RustImagePreview {
  width: number;
  height: number;
  pngBase64: string;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  onPickOutputDir,
  onConfirmExport,
  onCancelExport,
}) => {
  const t = useT();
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
  const preferences = useEditorStore((s) => s.preferences);
  const isExporting = useEditorStore((s) => s.isExporting);
  const exportProgress = useEditorStore((s) => s.exportProgress);

  const closeExportModal = useEditorStore((s) => s.closeExportModal);
  const setOutputName = useEditorStore((s) => s.setOutputName);
  const setPreferences = useEditorStore((s) => s.setPreferences);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const [previewIndex, setPreviewIndex] = useState(0);

  const isSelectionActive = activeTool === "rectangle" || activeTool === "hand";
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
        e.preventDefault();
        if (isExporting) {
          onCancelExport();
        } else {
          closeExportModal();
        }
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
  }, [areas.length, closeExportModal, isExporting, isMultiArea, isOpen, onCancelExport]);

  const orientedSize = image
    ? getOrientedSize(image.width, image.height, rotation)
    : null;

  const spritePreview = useMemo(() => {
    if (!orientedSize || activeTool !== "sprite") return null;
    return computeSpriteGridPreview(orientedSize.width, orientedSize.height, sprite);
  }, [activeTool, orientedSize, sprite]);

  const previewAreaForRust: Rect | null = useMemo(() => {
    if (!orientedSize) return null;
    if (mode === "batch") return selection;
    if (activeTool === "trim") {
      return trimPreviewBounds
        ? {
            x: trimPreviewBounds.x,
            y: trimPreviewBounds.y,
            width: trimPreviewBounds.width,
            height: trimPreviewBounds.height,
          }
        : null;
    }
    if (activeTool === "sprite") {
      return {
        x: 0,
        y: 0,
        width: orientedSize.width,
        height: orientedSize.height,
      };
    }
    if (isMultiArea) return areas[safePreviewIndex] ?? null;
    if (isSelectionActive) return selection;
    return null;
  }, [
    activeTool,
    areas,
    isMultiArea,
    isSelectionActive,
    mode,
    orientedSize,
    safePreviewIndex,
    selection,
    trimPreviewBounds,
  ]);

  useEffect(() => {
    if (!isOpen || !image || !previewAreaForRust) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let cancelled = false;

    invoke<RustImagePreview>("preview_crop_area", {
      sourcePath: image.path,
      rotation,
      flipH,
      flipV,
      area: previewAreaForRust,
      maxDim: 320,
    })
      .then((res) => {
        if (cancelled) return;
        const img = new window.Image();
        img.onload = () => {
          if (cancelled) return;
          const boxW = 240;
          const boxH = 168;
          canvas.width = boxW;
          canvas.height = boxH;
          ctx.clearRect(0, 0, boxW, boxH);

          const scale = Math.min((boxW - 16) / img.width, (boxH - 16) / img.height);
          const drawW = Math.max(1, Math.round(img.width * scale));
          const drawH = Math.max(1, Math.round(img.height * scale));
          const dx = Math.floor((boxW - drawW) / 2);
          const dy = Math.floor((boxH - drawH) / 2);

          if (preferences.outputFormat === "jpeg" || preferences.transparencyBg === "white") {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(dx, dy, drawW, drawH);
          } else if (preferences.transparencyBg === "black") {
            ctx.fillStyle = "#111111";
            ctx.fillRect(dx, dy, drawW, drawH);
          } else {
            const isLight = preferences.transparencyBg === "checker-light";
            const cell = 8;
            for (let y = dy; y < dy + drawH; y += cell) {
              for (let x = dx; x < dx + drawW; x += cell) {
                const even =
                  (Math.floor((x - dx) / cell) + Math.floor((y - dy) / cell)) % 2 === 0;
                ctx.fillStyle = isLight
                  ? even
                    ? "#ffffff"
                    : "#d4d4d4"
                  : even
                    ? "#2c2c2c"
                    : "#3a3a3a";
                ctx.fillRect(
                  x,
                  y,
                  Math.min(cell, dx + drawW - x),
                  Math.min(cell, dy + drawH - y)
                );
              }
            }
          }

          ctx.imageSmoothingEnabled = scale < 2;
          ctx.drawImage(img, dx, dy, drawW, drawH);
        };
        img.src = `data:image/png;base64,${res.pngBase64}`;
      })
      .catch(() => {
        if (cancelled) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      });

    return () => {
      cancelled = true;
    };
  }, [
    flipH,
    flipV,
    image,
    isOpen,
    preferences.outputFormat,
    preferences.transparencyBg,
    previewAreaForRust,
    rotation,
  ]);

  if (!isOpen) return null;

  const isBatch = mode === "batch";
  const effectiveOutputDir = resolveEffectiveOutputDir(
    preferences,
    outputDir,
    image?.path
  );
  const ext = getFormatExtension(preferences.outputFormat);
  const extUpper = ext.toUpperCase();
  const baseNameInput = outputName || image?.stem || "corte";

  const batchAnalysis =
    isBatch && selection
      ? images.reduce(
          (acc, img) => {
            const doc = useEditorStore.getState().docStates[img.path];
            const size = getOrientedSize(img.width, img.height, doc?.rotation ?? 0);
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
    orientedSize &&
    !doesRectFitSize(selection, orientedSize);

  const effectiveSpriteFiles =
    sprite.skipEmpty && spriteCount
      ? spriteCount.nonEmptyCells
      : spritePreview?.totalCells ?? 0;

  let title = t("export.titleDefault");
  let summaryLine = "";
  let outputPreview = `${renderNamePreview(preferences.namePattern, baseNameInput, {
    width: selection?.width,
    height: selection?.height,
  })}.${ext}`;
  let exportButtonLabel = t("common.export");
  let canConfirm = false;

  if (isBatch) {
    title = t("export.titleBatch", { count: images.length });
    summaryLine = selection
      ? t("export.areaSummary", {
          w: selection.width,
          h: selection.height,
          x: selection.x,
          y: selection.y,
        })
      : t("export.noSelection");
    outputPreview = t("export.filesCount", {
      count: batchAnalysis?.valid ?? 0,
      ext: extUpper,
    });
    exportButtonLabel =
      batchAnalysis && batchAnalysis.valid > 1
        ? t("common.exportN", { n: batchAnalysis.valid })
        : t("common.export");
    canConfirm = Boolean(
      effectiveOutputDir &&
        selection &&
        !isExporting &&
        (batchAnalysis?.valid ?? 0) > 0
    );
  } else if (activeTool === "sprite") {
    title = t("export.titleSprite");
    summaryLine =
      spritePreview && !spritePreview.error
        ? spritePreview.exceedsSafeLimit
          ? t("options.sprite.tooManyCells", {
              count: spritePreview.totalCells,
              max: MAX_SAFE_SPRITE_CELLS,
            })
          : t("export.spriteSummary", {
              count: effectiveSpriteFiles,
              w: spritePreview.cellWidth,
              h: spritePreview.cellHeight,
            })
        : spritePreview?.error ?? t("export.invalidGrid");
    const folderName = renderNamePreview("{name}", baseNameInput);
    const firstFile = renderNamePreview(preferences.namePattern, baseNameInput, {
      index: 1,
      row: 1,
      col: 1,
      width: spritePreview?.cellWidth,
      height: spritePreview?.cellHeight,
    });
    outputPreview = `${folderName}/${firstFile}.${ext}`;
    exportButtonLabel =
      effectiveSpriteFiles > 1
        ? t("common.exportN", { n: effectiveSpriteFiles })
        : t("common.export");
    canConfirm = Boolean(
      image &&
        effectiveOutputDir &&
        !isExporting &&
        spritePreview &&
        !spritePreview.error &&
        !spritePreview.exceedsSafeLimit &&
        effectiveSpriteFiles > 0
    );
  } else if (activeTool === "trim") {
    title = t("export.titleTrim");
    summaryLine = trimPreviewBounds
      ? t("export.singleSummary", {
          w: trimPreviewBounds.width,
          h: trimPreviewBounds.height,
          x: trimPreviewBounds.x,
          y: trimPreviewBounds.y,
        })
      : t("options.trim.noPixels");
    const trimName = renderNamePreview(preferences.namePattern, baseNameInput, {
      width: trimPreviewBounds?.width,
      height: trimPreviewBounds?.height,
    });
    outputPreview = `${trimName}.${ext}${trim.saveJson ? ` + ${renderNamePreview("{name}", baseNameInput)}_posicoes.json` : ""}`;
    canConfirm = Boolean(image && effectiveOutputDir && !isExporting && trimPreviewBounds);
  } else if (isMultiArea) {
    const activePreviewArea = areas[safePreviewIndex];
    const areaNum = safePreviewIndex + 1;
    title = t("export.titleMulti", { count: areas.length });
    summaryLine = activePreviewArea
      ? t("export.areaNSummary", {
          n: areaNum,
          w: activePreviewArea.width,
          h: activePreviewArea.height,
          x: activePreviewArea.x,
          y: activePreviewArea.y,
        })
      : "";
    const multiName = renderNamePreview(preferences.namePattern, baseNameInput, {
      index: areaNum,
      width: activePreviewArea?.width,
      height: activePreviewArea?.height,
    });
    outputPreview = `${multiName}.${ext}`;
    exportButtonLabel = t("common.exportN", { n: areas.length });
    canConfirm = Boolean(image && effectiveOutputDir && !isExporting);
  } else {
    title = t("export.titleSingle");
    summaryLine = selection
      ? t("export.singleSummary", {
          w: selection.width,
          h: selection.height,
          x: selection.x,
          y: selection.y,
        })
      : t("export.drawSelectionFirst");
    canConfirm = Boolean(
      image && selection && !singleRectOutOfBounds && effectiveOutputDir && !isExporting
    );
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={() => {
        if (!isExporting) closeExportModal();
      }}
    >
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
            onClick={isExporting ? onCancelExport : closeExportModal}
            disabled={Boolean(exportProgress?.cancelling)}
            aria-label={t("common.close")}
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
                  title={t("export.prevSlide")}
                  aria-label={t("export.prevSlide")}
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="carousel-counter">
                  {t("export.slideCounter", {
                    current: safePreviewIndex + 1,
                    total: areas.length,
                  })}
                </span>
                <button
                  type="button"
                  className="carousel-btn"
                  onClick={() => setPreviewIndex((i) => (i + 1) % areas.length)}
                  title={t("export.nextSlide")}
                  aria-label={t("export.nextSlide")}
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
              <label htmlFor="modal-output-dir">{t("export.outputDir")}</label>
              <div className="folder-row">
                <input
                  id="modal-output-dir"
                  type="text"
                  readOnly
                  value={effectiveOutputDir}
                  placeholder={t("export.outputDirPlaceholder")}
                  title={effectiveOutputDir}
                />
                <button
                  type="button"
                  className="btn-icon-square"
                  onClick={onPickOutputDir}
                  title={t("export.pickDir")}
                >
                  <Folder size={14} />
                </button>
              </div>
            </div>

            {!isBatch && (
              <div className="panel-field">
                <label htmlFor="modal-output-name">
                  {activeTool === "sprite"
                    ? t("export.nameSubfolder")
                    : isMultiArea
                      ? t("export.namePrefix")
                      : t("export.nameFile")}
                </label>
                <input
                  id="modal-output-name"
                  type="text"
                  value={outputName}
                  placeholder={t("export.namePlaceholder")}
                  onChange={(e) => setOutputName(e.target.value)}
                />
              </div>
            )}

            <div className="export-format-row">
              <div className="panel-field">
                <label htmlFor="modal-output-format">{t("export.format")}</label>
                <Select<OutputFormat>
                  id="modal-output-format"
                  value={preferences.outputFormat}
                  options={[
                    { value: "png", label: t("export.formatPng") },
                    { value: "webp", label: t("export.formatWebp") },
                    { value: "jpeg", label: t("export.formatJpeg") },
                  ]}
                  onChange={(outputFormat) => setPreferences({ outputFormat })}
                />
              </div>

              {preferences.outputFormat === "jpeg" && (
                <div className="panel-field">
                  <label htmlFor="modal-jpeg-q">
                    {t("export.jpegQuality")} ({preferences.jpegQuality}%)
                  </label>
                  <input
                    id="modal-jpeg-q"
                    type="range"
                    className="ui-range"
                    min={MIN_JPEG_QUALITY}
                    max={MAX_JPEG_QUALITY}
                    step={5}
                    value={preferences.jpegQuality}
                    onChange={(e) =>
                      setPreferences({ jpegQuality: Number(e.target.value) })
                    }
                  />
                </div>
              )}
            </div>

            {preferences.outputFormat === "jpeg" && (
              <div className="panel-alert is-warning">
                <AlertTriangle size={13} />
                <span>{t("export.jpegWarning")}</span>
              </div>
            )}

            {singleRectOutOfBounds && (
              <div className="panel-alert is-warning">
                <AlertTriangle size={13} />
                <span>{t("export.outOfBoundsWarn")}</span>
              </div>
            )}

            {isBatch && batchAnalysis && batchAnalysis.skipped.length > 0 && (
              <div className="panel-alert is-warning">
                <AlertTriangle size={13} />
                <span>
                  {t("export.batchSkippedWarn", {
                    count: batchAnalysis.skipped.length,
                    files: batchAnalysis.skipped.join(", "),
                  })}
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
                    {t("export.spriteRemainderWarn", {
                      x: spritePreview.remainderX,
                      y: spritePreview.remainderY,
                    })}
                  </span>
                </div>
              )}
          </div>
        </div>

        {isExporting && (
          <div className="export-progress-box" role="status" aria-live="polite">
            <div className="export-progress-row">
              <span className="export-progress-label">
                {exportProgress?.cancelling
                  ? t("export.cancelling")
                  : exportProgress && exportProgress.total > 1
                    ? t("export.progressCount", {
                        current: Math.min(exportProgress.current, exportProgress.total),
                        total: exportProgress.total,
                      })
                    : t("export.progressPreparing")}
              </span>
              {exportProgress && exportProgress.total > 1 && (
                <span className="export-progress-pct">
                  {Math.round(
                    (Math.min(exportProgress.current, exportProgress.total) /
                      exportProgress.total) *
                      100
                  )}
                  %
                </span>
              )}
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

        <div className="modal-footer">
          <span className="modal-shortcut-hint">{t("export.quickHint")}</span>
          <div className="modal-footer-actions">
            <button
              type="button"
              className="btn-secondary-compact"
              onClick={isExporting ? onCancelExport : closeExportModal}
              disabled={Boolean(isExporting && exportProgress?.cancelling)}
            >
              {isExporting
                ? exportProgress?.cancelling
                  ? t("export.cancelling")
                  : t("export.cancelExport")
                : t("common.cancel")}
            </button>
            <button
              type="button"
              className="btn-export-primary btn-modal-export"
              disabled={!canConfirm}
              onClick={onConfirmExport}
            >
              <Download size={14} />
              <span>{isExporting ? t("common.exporting") : exportButtonLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
