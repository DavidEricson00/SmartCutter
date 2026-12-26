import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Download,
  Grid3x3,
  Hand,
  Images,
  Maximize2,
  Plus,
  RotateCcw,
  Scan,
  SlidersHorizontal,
  SquareDashed,
  Trash2,
} from "lucide-react";
import { ScrubNumberInput } from "../components/ScrubNumberInput";
import {
  computeRectFieldLimits,
  computeSpriteFieldLimits,
  computeTrimFieldLimits,
} from "../components/fieldLimits";
import { useT } from "../i18n";
import { doesRectFitSize, useEditorStore } from "../store/useEditorStore";
import { clampRectToBounds, getOrientedSize } from "../tools/rectangle/rectMath";
import {
  computeSpriteGridPreview,
  isSpriteGridDenseAtZoom,
  MAX_SAFE_SPRITE_CELLS,
} from "../tools/sprite/spriteMath";

interface ToolOptionsBarProps {
  onOpenExportModal: () => void;
  onOpenBatchExportModal: () => void;
}

export const ToolOptionsBar: React.FC<ToolOptionsBarProps> = ({
  onOpenExportModal,
  onOpenBatchExportModal,
}) => {
  const t = useT();
  const image = useEditorStore((s) => s.image);
  const images = useEditorStore((s) => s.images);
  const activeTool = useEditorStore((s) => s.activeTool);
  const rotation = useEditorStore((s) => s.rotation);
  const zoom = useEditorStore((s) => s.zoom);
  const areas = useEditorStore((s) => s.areas);
  const activeAreaIndex = useEditorStore((s) => s.activeAreaIndex);
  const selection = useEditorStore((s) => s.selection);
  const keepArea = useEditorStore((s) => s.keepArea);
  const sprite = useEditorStore((s) => s.sprite);
  const spriteCount = useEditorStore((s) => s.spriteCount);
  const spriteCountLoading = useEditorStore((s) => s.spriteCountLoading);
  const trim = useEditorStore((s) => s.trim);
  const trimPreviewBounds = useEditorStore((s) => s.trimPreviewBounds);
  const trimPreviewLoading = useEditorStore((s) => s.trimPreviewLoading);

  const setSelection = useEditorStore((s) => s.setSelection);
  const addCropArea = useEditorStore((s) => s.addCropArea);
  const selectCropArea = useEditorStore((s) => s.selectCropArea);
  const removeActiveCropArea = useEditorStore((s) => s.removeActiveCropArea);
  const setKeepArea = useEditorStore((s) => s.setKeepArea);
  const updateSprite = useEditorStore((s) => s.updateSprite);
  const resetSprite = useEditorStore((s) => s.resetSprite);
  const updateTrim = useEditorStore((s) => s.updateTrim);
  const fitToScreen = useEditorStore((s) => s.fitToScreen);
  const zoomTo100 = useEditorStore((s) => s.zoomTo100);

  const [advOpen, setAdvOpen] = useState(false);
  const advRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!advOpen) return;
    const onDown = (e: MouseEvent) => {
      if (advRef.current && !advRef.current.contains(e.target as Node)) {
        setAdvOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [advOpen]);

  const orientedSize = image
    ? getOrientedSize(image.width, image.height, rotation)
    : null;

  const rectLimits = useMemo(
    () => computeRectFieldLimits(orientedSize, selection),
    [orientedSize, selection]
  );

  const spriteLimits = useMemo(
    () => computeSpriteFieldLimits(orientedSize, sprite),
    [orientedSize, sprite]
  );

  const trimLimits = useMemo(
    () => computeTrimFieldLimits(orientedSize),
    [orientedSize]
  );

  const spritePreview = useMemo(() => {
    if (!orientedSize || activeTool !== "sprite") return null;
    return computeSpriteGridPreview(orientedSize.width, orientedSize.height, sprite);
  }, [activeTool, orientedSize, sprite]);

  const rectOutOfBounds = Boolean(
    selection && orientedSize && !doesRectFitSize(selection, orientedSize)
  );

  const updateRectField = (field: "x" | "y" | "width" | "height", val: number) => {
    if (!orientedSize) return;
    const base = selection ?? { x: 0, y: 0, width: 1, height: 1 };
    const nextRect = clampRectToBounds(
      {
        x: field === "x" ? Math.max(0, val) : base.x,
        y: field === "y" ? Math.max(0, val) : base.y,
        width: field === "width" ? Math.max(1, val) : base.width,
        height: field === "height" ? Math.max(1, val) : base.height,
      },
      orientedSize
    );
    setSelection(nextRect, true);
  };

  const spriteFileCountLabel = () => {
    if (!spritePreview || spritePreview.error) return null;
    if (sprite.skipEmpty) {
      if (spriteCountLoading) return t("options.sprite.counting");
      if (spriteCount) {
        return spriteCount.skippedCells > 0
          ? t("options.sprite.filesCountSkipped", {
              count: spriteCount.nonEmptyCells,
              skipped: spriteCount.skippedCells,
            })
          : t("options.sprite.filesCount", { count: spriteCount.nonEmptyCells });
      }
    }
    return t("options.sprite.filesCount", { count: spritePreview.totalCells });
  };

  return (
    <div className="options-bar" role="toolbar" aria-label={t("options.aria")}>
      {activeTool === "rectangle" && (
        <>
          <div className="options-tool-badge">
            <SquareDashed size={14} />
            <span>{t("tool.rectangle.short")}</span>
          </div>

          <div className="bar-divider" />

          <div className="options-fields">
            <ScrubNumberInput
              label={t("options.x")}
              value={selection?.x ?? null}
              min={rectLimits.x.min}
              max={rectLimits.x.max}
              disabled={!image}
              title={t("options.xTitle")}
              onChange={(v) => updateRectField("x", v)}
            />
            <ScrubNumberInput
              label={t("options.y")}
              value={selection?.y ?? null}
              min={rectLimits.y.min}
              max={rectLimits.y.max}
              disabled={!image}
              title={t("options.yTitle")}
              onChange={(v) => updateRectField("y", v)}
            />
            <ScrubNumberInput
              label={t("options.w")}
              value={selection?.width ?? null}
              min={rectLimits.width.min}
              max={rectLimits.width.max}
              disabled={!image}
              title={t("options.wTitle")}
              onChange={(v) => updateRectField("width", v)}
            />
            <ScrubNumberInput
              label={t("options.h")}
              value={selection?.height ?? null}
              min={rectLimits.height.min}
              max={rectLimits.height.max}
              disabled={!image}
              title={t("options.hTitle")}
              onChange={(v) => updateRectField("height", v)}
            />
          </div>

          <label className="inline-check" title={t("options.keepAreaTitle")}>
            <input
              type="checkbox"
              checked={keepArea}
              onChange={(e) => setKeepArea(e.target.checked)}
            />
            <span>{t("options.keepArea")}</span>
          </label>

          <div className="bar-divider" />

          <div className="options-actions">
            <button
              type="button"
              className="btn-flat"
              onClick={addCropArea}
              disabled={!image || !selection}
              title={t("options.addAreaTitle")}
            >
              <Plus size={13} />
              <span>{t("options.addArea")}</span>
            </button>
            <button
              type="button"
              className="btn-flat"
              onClick={() => setSelection(null, true)}
              disabled={!image || areas.length === 0}
              title={`${t("menu.edit.clearSelection")} (Esc)`}
            >
              <RotateCcw size={13} />
              <span>{t("options.clearSelection")}</span>
            </button>
            {areas.length > 1 && (
              <>
                <div
                  className="area-pills"
                  role="group"
                  aria-label={t("options.numberedAreasAria")}
                >
                  {areas.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className={`area-pill${idx === activeAreaIndex ? " is-active" : ""}`}
                      onClick={() => selectCropArea(idx)}
                      title={t("options.areaN", { n: idx + 1 })}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn-flat"
                  onClick={removeActiveCropArea}
                  title={t("options.deleteAreaTitle")}
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </div>

          {rectOutOfBounds && (
            <span className="options-warning" title={t("options.areaOutOfBoundsTitle")}>
              <AlertTriangle size={12} />
              <span>{t("options.areaOutOfBounds")}</span>
            </span>
          )}

          <div className="bar-spacer" />

          {images.length > 1 && (
            <button
              type="button"
              className="btn-flat btn-accent-subtle"
              disabled={!selection}
              onClick={onOpenBatchExportModal}
              title={t("options.exportAllTitle")}
            >
              <Images size={13} />
              <span>{t("options.exportAll", { count: images.length })}</span>
            </button>
          )}
        </>
      )}

      {activeTool === "sprite" && (
        <>
          <div className="options-tool-badge">
            <Grid3x3 size={14} />
            <span>{t("tool.sprite.short")}</span>
          </div>

          <div className="bar-divider" />

          <div
            className="segmented-toggle"
            role="group"
            aria-label={t("options.sprite.modeAria")}
          >
            <button
              type="button"
              className={`seg-btn${sprite.mode === "cell" ? " is-active" : ""}`}
              onClick={() => updateSprite({ mode: "cell" })}
              title={t("options.sprite.cellTitle")}
            >
              {t("options.sprite.cell")}
            </button>
            <button
              type="button"
              className={`seg-btn${sprite.mode === "grid" ? " is-active" : ""}`}
              onClick={() => updateSprite({ mode: "grid" })}
              title={t("options.sprite.gridTitle")}
            >
              {t("options.sprite.grid")}
            </button>
          </div>

          <div className="options-fields">
            {sprite.mode === "cell" ? (
              <>
                <ScrubNumberInput
                  label={t("options.w")}
                  value={sprite.cellWidth}
                  min={spriteLimits.cellWidth.min}
                  max={spriteLimits.cellWidth.max}
                  title={t("options.sprite.cellWTitle")}
                  onChange={(v) => updateSprite({ cellWidth: v })}
                />
                <ScrubNumberInput
                  label={t("options.h")}
                  value={sprite.cellHeight}
                  min={spriteLimits.cellHeight.min}
                  max={spriteLimits.cellHeight.max}
                  title={t("options.sprite.cellHTitle")}
                  onChange={(v) => updateSprite({ cellHeight: v })}
                />
              </>
            ) : (
              <>
                <ScrubNumberInput
                  label={t("options.sprite.cols")}
                  value={sprite.columns}
                  min={spriteLimits.columns.min}
                  max={spriteLimits.columns.max}
                  title={t("options.sprite.colsTitle")}
                  onChange={(v) => updateSprite({ columns: v })}
                />
                <ScrubNumberInput
                  label={t("options.sprite.rows")}
                  value={sprite.rows}
                  min={spriteLimits.rows.min}
                  max={spriteLimits.rows.max}
                  title={t("options.sprite.rowsTitle")}
                  onChange={(v) => updateSprite({ rows: v })}
                />
              </>
            )}
          </div>

          <div className="popover-anchor" ref={advRef}>
            <button
              type="button"
              className={`btn-flat${advOpen ? " is-toggled" : ""}`}
              onClick={() => setAdvOpen((v) => !v)}
              title={t("options.sprite.advancedTitle")}
            >
              <SlidersHorizontal size={13} />
              <span>{t("options.sprite.advanced")}</span>
            </button>

            {advOpen && (
              <div className="options-popover">
                <div className="popover-grid">
                  <ScrubNumberInput
                    label={t("options.sprite.margin")}
                    layout="stacked"
                    value={sprite.margin}
                    min={spriteLimits.margin.min}
                    max={spriteLimits.margin.max}
                    title={t("options.sprite.marginTitle")}
                    onChange={(v) => updateSprite({ margin: v })}
                  />
                  <ScrubNumberInput
                    label={t("options.sprite.spacing")}
                    layout="stacked"
                    value={sprite.spacing}
                    min={spriteLimits.spacing.min}
                    max={spriteLimits.spacing.max}
                    title={t("options.sprite.spacingTitle")}
                    onChange={(v) => updateSprite({ spacing: v })}
                  />
                  <ScrubNumberInput
                    label={t("options.sprite.dx")}
                    layout="stacked"
                    value={sprite.offsetX}
                    min={spriteLimits.offsetX.min}
                    max={spriteLimits.offsetX.max}
                    title={t("options.sprite.dxTitle")}
                    onChange={(v) => updateSprite({ offsetX: v })}
                  />
                  <ScrubNumberInput
                    label={t("options.sprite.dy")}
                    layout="stacked"
                    value={sprite.offsetY}
                    min={spriteLimits.offsetY.min}
                    max={spriteLimits.offsetY.max}
                    title={t("options.sprite.dyTitle")}
                    onChange={(v) => updateSprite({ offsetY: v })}
                  />
                </div>
                <label className="inline-check popover-check">
                  <input
                    type="checkbox"
                    checked={sprite.skipEmpty}
                    onChange={(e) => updateSprite({ skipEmpty: e.target.checked })}
                  />
                  <span>{t("options.sprite.skipEmpty")}</span>
                </label>
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn-flat"
            onClick={resetSprite}
            title={t("options.sprite.resetTitle")}
          >
            <RotateCcw size={13} />
            <span>{t("options.sprite.reset")}</span>
          </button>

          {spritePreview && !spritePreview.error && (
            <>
              <div className="bar-divider" />
              {spritePreview.exceedsSafeLimit ? (
                <span
                  className="options-warning"
                  title={t("options.sprite.tooManyCellsTitle", {
                    max: MAX_SAFE_SPRITE_CELLS,
                  })}
                >
                  <AlertTriangle size={12} />
                  <span>
                    {t("options.sprite.tooManyCells", {
                      count: spritePreview.totalCells,
                      max: MAX_SAFE_SPRITE_CELLS,
                    })}
                  </span>
                </span>
              ) : (
                <>
                  <span className="options-summary">
                    {spriteFileCountLabel()} ({spritePreview.cellWidth}×{spritePreview.cellHeight} px)
                  </span>
                  {isSpriteGridDenseAtZoom(spritePreview, zoom) && (
                    <span
                      className="options-warning"
                      title={t("options.sprite.denseGridTitle")}
                    >
                      <AlertTriangle size={12} />
                      <span>{t("options.sprite.denseGrid")}</span>
                    </span>
                  )}
                  {!spritePreview.isExact && (
                    <span className="options-warning" title={t("options.sprite.remainderTitle")}>
                      <AlertTriangle size={12} />
                      <span>
                        {t("options.sprite.remainder", {
                          x: spritePreview.remainderX,
                          y: spritePreview.remainderY,
                        })}
                      </span>
                    </span>
                  )}
                </>
              )}
            </>
          )}
          {spritePreview?.error && (
            <span className="options-warning">
              <AlertTriangle size={12} />
              <span>{spritePreview.error}</span>
            </span>
          )}

          <div className="bar-spacer" />

          <button
            type="button"
            className="btn-flat btn-accent-solid"
            disabled={
              !image ||
              Boolean(spritePreview?.error) ||
              Boolean(spritePreview?.exceedsSafeLimit)
            }
            onClick={onOpenExportModal}
            title={t("options.exportTitle")}
          >
            <Download size={13} />
            <span>{t("options.export")}</span>
          </button>
        </>
      )}

      {activeTool === "trim" && (
        <>
          <div className="options-tool-badge">
            <Scan size={14} />
            <span>{t("tool.trim.short")}</span>
          </div>

          <div className="bar-divider" />

          <div className="options-fields">
            <ScrubNumberInput
              label={t("options.trim.threshold")}
              value={trim.alphaThreshold}
              min={trimLimits.alphaThreshold.min}
              max={trimLimits.alphaThreshold.max}
              title={t("options.trim.thresholdTitle")}
              onChange={(v) => updateTrim({ alphaThreshold: v })}
            />
            <ScrubNumberInput
              label={t("options.trim.margin")}
              value={trim.margin}
              min={trimLimits.margin.min}
              max={trimLimits.margin.max}
              title={t("options.trim.marginTitle")}
              onChange={(v) => updateTrim({ margin: v })}
            />
          </div>

          <label className="inline-check" title={t("options.trim.saveJsonTitle")}>
            <input
              type="checkbox"
              checked={trim.saveJson}
              onChange={(e) => updateTrim({ saveJson: e.target.checked })}
            />
            <span>{t("options.trim.saveJson")}</span>
          </label>

          {image && (
            <>
              <div className="bar-divider" />
              <span className="options-summary">
                {trimPreviewLoading
                  ? t("options.trim.calculating")
                  : trimPreviewBounds
                    ? t("options.trim.bounds", {
                        w: trimPreviewBounds.width,
                        h: trimPreviewBounds.height,
                        x: trimPreviewBounds.x,
                        y: trimPreviewBounds.y,
                      })
                    : t("options.trim.noPixels")}
              </span>
            </>
          )}

          <div className="bar-spacer" />

          <button
            type="button"
            className="btn-flat btn-accent-solid"
            disabled={!image || !trimPreviewBounds}
            onClick={onOpenExportModal}
            title={t("options.exportTitle")}
          >
            <Download size={13} />
            <span>{t("options.export")}</span>
          </button>
        </>
      )}

      {activeTool === "hand" && (
        <>
          <div className="options-tool-badge">
            <Hand size={14} />
            <span>{t("tool.hand")}</span>
          </div>

          <div className="bar-divider" />

          <div className="options-actions">
            <button
              type="button"
              className="btn-flat"
              onClick={fitToScreen}
              disabled={!image}
              title={t("options.hand.fit")}
            >
              <Maximize2 size={13} />
              <span>{t("options.hand.fit")}</span>
            </button>
            <button
              type="button"
              className="btn-flat"
              onClick={zoomTo100}
              disabled={!image}
              title={t("options.hand.zoom100")}
            >
              <span>100%</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
};
