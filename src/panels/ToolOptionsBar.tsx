import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CircleDashed,
  Contrast,
  Download,
  Eraser,
  FolderInput,
  Grid3x3,
  Hand,
  Images,
  Lasso,
  Maximize,
  Maximize2,
  Plus,
  RotateCcw,
  Save,
  Scan,
  Scissors,
  SlidersHorizontal,
  SquareDashed,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { ScrubNumberInput } from "../components/ScrubNumberInput";
import { doesRectFitSize, useEditorStore } from "../store/useEditorStore";
import { clampRectToBounds, getOrientedSize } from "../tools/rectangle/rectMath";
import {
  makeRectArea,
  resizeSelectionArea,
} from "../tools/selection/selectionModel";
import { computeSpriteGridPreview } from "../tools/sprite/spriteMath";

interface ToolOptionsBarProps {
  onOpenExportModal: () => void;
  onOpenBatchExportModal: () => void;
  onSaveAreaJson: () => void;
  onLoadAreaJson: () => void;
}

export const ToolOptionsBar: React.FC<ToolOptionsBarProps> = ({
  onOpenExportModal,
  onOpenBatchExportModal,
  onSaveAreaJson,
  onLoadAreaJson,
}) => {
  const image = useEditorStore((s) => s.image);
  const images = useEditorStore((s) => s.images);
  const activeTool = useEditorStore((s) => s.activeTool);
  const lassoMode = useEditorStore((s) => s.lassoMode);
  const wand = useEditorStore((s) => s.wand);
  const wandLoading = useEditorStore((s) => s.wandLoading);
  const selectionFeather = useEditorStore((s) => s.selectionFeather);
  const rotation = useEditorStore((s) => s.rotation);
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
  const setLassoMode = useEditorStore((s) => s.setLassoMode);
  const updateWand = useEditorStore((s) => s.updateWand);
  const setSelectionFeather = useEditorStore((s) => s.setSelectionFeather);
  const addCropArea = useEditorStore((s) => s.addCropArea);
  const selectCropArea = useEditorStore((s) => s.selectCropArea);
  const removeActiveCropArea = useEditorStore((s) => s.removeActiveCropArea);
  const invertActiveSelection = useEditorStore((s) => s.invertActiveSelection);
  const eraseActiveSelection = useEditorStore((s) => s.eraseActiveSelection);
  const keepOnlyActiveSelection = useEditorStore((s) => s.keepOnlyActiveSelection);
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

  const spritePreview = useMemo(() => {
    if (!orientedSize || activeTool !== "sprite") return null;
    return computeSpriteGridPreview(orientedSize.width, orientedSize.height, sprite);
  }, [activeTool, orientedSize, sprite]);

  const isSelectionTool =
    activeTool === "rectangle" ||
    activeTool === "ellipse" ||
    activeTool === "lasso" ||
    activeTool === "wand";

  const rectOutOfBounds = Boolean(
    selection &&
      !selection.inverted &&
      orientedSize &&
      !doesRectFitSize(selection, orientedSize)
  );

  const updateRectField = (field: "x" | "y" | "width" | "height", val: number) => {
    if (!orientedSize) return;
    const base = selection ?? makeRectArea({ x: 0, y: 0, width: 1, height: 1 });
    const nextRect = clampRectToBounds(
      {
        x: field === "x" ? Math.max(0, val) : base.x,
        y: field === "y" ? Math.max(0, val) : base.y,
        width: field === "width" ? Math.max(1, val) : base.width,
        height: field === "height" ? Math.max(1, val) : base.height,
      },
      orientedSize
    );
    setSelection(resizeSelectionArea(base, nextRect, orientedSize), true);
  };

  const selectFullImage = () => {
    if (!orientedSize) return;
    setSelection(
      makeRectArea(
        { x: 0, y: 0, width: orientedSize.width, height: orientedSize.height },
        selectionFeather
      ),
      true
    );
  };

  const spriteFileCountLabel = () => {
    if (!spritePreview || spritePreview.error) return null;
    if (sprite.skipEmpty) {
      if (spriteCountLoading) return "Contando...";
      if (spriteCount) {
        return `${spriteCount.nonEmptyCells} arquivo(s)${
          spriteCount.skippedCells > 0 ? ` (${spriteCount.skippedCells} vazias)` : ""
        }`;
      }
    }
    return `${spritePreview.cells.length} arquivo(s)`;
  };

  const selectionToolBadge = () => {
    switch (activeTool) {
      case "ellipse":
        return (
          <>
            <CircleDashed size={14} />
            <span>Elipse</span>
          </>
        );
      case "lasso":
        return (
          <>
            <Lasso size={14} />
            <span>Laço</span>
          </>
        );
      case "wand":
        return (
          <>
            <Wand2 size={14} />
            <span>Varinha</span>
          </>
        );
      default:
        return (
          <>
            <SquareDashed size={14} />
            <span>Retângulo</span>
          </>
        );
    }
  };

  return (
    <div className="options-bar" role="toolbar" aria-label="Opções da ferramenta">
      {isSelectionTool && (
        <>
          <div className="options-tool-badge">{selectionToolBadge()}</div>

          <div className="bar-divider" />

          {(activeTool === "rectangle" || activeTool === "ellipse") && (
            <div className="options-fields">
              <ScrubNumberInput
                label="X"
                value={selection?.x ?? null}
                min={0}
                max={orientedSize ? orientedSize.width - 1 : 99999}
                disabled={!image}
                title="Posição X"
                onChange={(v) => updateRectField("x", v)}
              />
              <ScrubNumberInput
                label="Y"
                value={selection?.y ?? null}
                min={0}
                max={orientedSize ? orientedSize.height - 1 : 99999}
                disabled={!image}
                title="Posição Y"
                onChange={(v) => updateRectField("y", v)}
              />
              <ScrubNumberInput
                label="L"
                value={selection?.width ?? null}
                min={1}
                max={orientedSize?.width ?? 99999}
                disabled={!image}
                title="Largura"
                onChange={(v) => updateRectField("width", v)}
              />
              <ScrubNumberInput
                label="A"
                value={selection?.height ?? null}
                min={1}
                max={orientedSize?.height ?? 99999}
                disabled={!image}
                title="Altura"
                onChange={(v) => updateRectField("height", v)}
              />
            </div>
          )}

          {activeTool === "lasso" && (
            <div className="segmented-toggle" role="group" aria-label="Modo do laço">
              <button
                type="button"
                className={`seg-btn${lassoMode === "freehand" ? " is-active" : ""}`}
                onClick={() => setLassoMode("freehand")}
                title="Laço livre"
              >
                Livre
              </button>
              <button
                type="button"
                className={`seg-btn${lassoMode === "polygon" ? " is-active" : ""}`}
                onClick={() => setLassoMode("polygon")}
                title="Laço poligonal"
              >
                Poligonal
              </button>
            </div>
          )}

          {activeTool === "wand" && (
            <>
              <ScrubNumberInput
                label="Tolerância"
                value={wand.tolerance}
                min={0}
                max={255}
                title="Tolerância de cor"
                onChange={(v) => updateWand({ tolerance: v })}
              />
              <label className="inline-check" title="Selecionar apenas pixels conectados">
                <input
                  type="checkbox"
                  checked={wand.contiguous}
                  onChange={(e) => updateWand({ contiguous: e.target.checked })}
                />
                <span>Contígua</span>
              </label>
              {wandLoading && <span className="options-summary">Calculando...</span>}
            </>
          )}

          <div className="bar-divider" />

          <ScrubNumberInput
            label="Suavizar"
            value={selection ? selection.feather : selectionFeather}
            min={0}
            max={50}
            title="Suavização da borda em pixels"
            onChange={(v) => setSelectionFeather(v)}
          />

          <label className="inline-check" title="Manter área ao trocar imagem">
            <input
              type="checkbox"
              checked={keepArea}
              onChange={(e) => setKeepArea(e.target.checked)}
            />
            <span>Manter área</span>
          </label>

          <div className="bar-divider" />

          <div className="options-actions">
            <button
              type="button"
              className="btn-flat"
              onClick={addCropArea}
              disabled={!image || !selection}
              title="Adicionar nova área de recorte"
            >
              <Plus size={13} />
              <span>Área</span>
            </button>
            {areas.length > 1 && (
              <>
                <div className="area-pills" role="group" aria-label="Áreas numeradas">
                  {areas.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className={`area-pill${idx === activeAreaIndex ? " is-active" : ""}`}
                      onClick={() => selectCropArea(idx)}
                      title={`Área ${idx + 1}`}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn-flat"
                  onClick={removeActiveCropArea}
                  title="Excluir área numerada"
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}

            <button
              type="button"
              className={`btn-flat${selection?.inverted ? " is-toggled" : ""}`}
              onClick={invertActiveSelection}
              disabled={!selection}
              title="Inverter seleção (Ctrl+Shift+I)"
            >
              <Contrast size={13} />
              <span>Inverter</span>
            </button>
            <button
              type="button"
              className="btn-flat"
              onClick={eraseActiveSelection}
              disabled={!selection}
              title="Remover seleção (Delete)"
            >
              <Eraser size={13} />
            </button>
            <button
              type="button"
              className="btn-flat"
              onClick={keepOnlyActiveSelection}
              disabled={!selection}
              title="Manter só a seleção"
            >
              <Scissors size={13} />
            </button>
            <button
              type="button"
              className="btn-flat"
              onClick={selectFullImage}
              disabled={!image}
              title="Selecionar tudo (Ctrl+A)"
            >
              <Maximize size={13} />
            </button>
            <button
              type="button"
              className="btn-flat"
              onClick={() => setSelection(null, true)}
              disabled={!selection}
              title="Limpar seleção (Esc)"
            >
              <X size={13} />
            </button>
            <button
              type="button"
              className="btn-flat"
              onClick={onSaveAreaJson}
              disabled={!image || !selection}
              title="Salvar área (JSON)"
            >
              <Save size={13} />
            </button>
            <button
              type="button"
              className="btn-flat"
              onClick={onLoadAreaJson}
              title="Carregar área (JSON)"
            >
              <FolderInput size={13} />
            </button>
          </div>

          {rectOutOfBounds && (
            <span className="options-warning" title="Área fora da imagem">
              <AlertTriangle size={12} />
              <span>Área não cabe</span>
            </span>
          )}

          <div className="bar-spacer" />

          {images.length > 1 && (
            <button
              type="button"
              className="btn-flat btn-accent-subtle"
              disabled={!selection}
              onClick={onOpenBatchExportModal}
              title="Exportar em todas as imagens abertas"
            >
              <Images size={13} />
              <span>Exportar em todas ({images.length})</span>
            </button>
          )}
        </>
      )}

      {activeTool === "sprite" && (
        <>
          <div className="options-tool-badge">
            <Grid3x3 size={14} />
            <span>Sprites</span>
          </div>

          <div className="bar-divider" />

          <div className="segmented-toggle" role="group" aria-label="Modo de divisão">
            <button
              type="button"
              className={`seg-btn${sprite.mode === "cell" ? " is-active" : ""}`}
              onClick={() => updateSprite({ mode: "cell" })}
              title="Tamanho da célula"
            >
              Célula
            </button>
            <button
              type="button"
              className={`seg-btn${sprite.mode === "grid" ? " is-active" : ""}`}
              onClick={() => updateSprite({ mode: "grid" })}
              title="Colunas e linhas"
            >
              Col/Lin
            </button>
          </div>

          <div className="options-fields">
            {sprite.mode === "cell" ? (
              <>
                <ScrubNumberInput
                  label="L"
                  value={sprite.cellWidth}
                  min={1}
                  title="Largura da célula"
                  onChange={(v) => updateSprite({ cellWidth: v })}
                />
                <ScrubNumberInput
                  label="A"
                  value={sprite.cellHeight}
                  min={1}
                  title="Altura da célula"
                  onChange={(v) => updateSprite({ cellHeight: v })}
                />
              </>
            ) : (
              <>
                <ScrubNumberInput
                  label="Col"
                  value={sprite.columns}
                  min={1}
                  title="Colunas"
                  onChange={(v) => updateSprite({ columns: v })}
                />
                <ScrubNumberInput
                  label="Lin"
                  value={sprite.rows}
                  min={1}
                  title="Linhas"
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
              title="Opções avançadas"
            >
              <SlidersHorizontal size={13} />
              <span>Avançado</span>
            </button>

            {advOpen && (
              <div className="options-popover">
                <div className="popover-grid">
                  <ScrubNumberInput
                    label="Margem"
                    layout="stacked"
                    value={sprite.margin}
                    min={0}
                    title="Margem externa"
                    onChange={(v) => updateSprite({ margin: v })}
                  />
                  <ScrubNumberInput
                    label="Espaço"
                    layout="stacked"
                    value={sprite.spacing}
                    min={0}
                    title="Espaço entre células"
                    onChange={(v) => updateSprite({ spacing: v })}
                  />
                  <ScrubNumberInput
                    label="DX"
                    layout="stacked"
                    value={sprite.offsetX}
                    min={0}
                    title="Deslocamento X"
                    onChange={(v) => updateSprite({ offsetX: v })}
                  />
                  <ScrubNumberInput
                    label="DY"
                    layout="stacked"
                    value={sprite.offsetY}
                    min={0}
                    title="Deslocamento Y"
                    onChange={(v) => updateSprite({ offsetY: v })}
                  />
                </div>
                <label className="inline-check popover-check">
                  <input
                    type="checkbox"
                    checked={sprite.skipEmpty}
                    onChange={(e) => updateSprite({ skipEmpty: e.target.checked })}
                  />
                  <span>Ignorar vazias</span>
                </label>
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn-flat"
            onClick={resetSprite}
            title="Restaurar padrão"
          >
            <RotateCcw size={13} />
            <span>Limpar</span>
          </button>

          {spritePreview && !spritePreview.error && (
            <>
              <div className="bar-divider" />
              <span className="options-summary">
                {spriteFileCountLabel()} ({spritePreview.cellWidth}×{spritePreview.cellHeight} px)
              </span>
              {!spritePreview.isExact && (
                <span className="options-warning" title="Divisão não exata">
                  <AlertTriangle size={12} />
                  <span>
                    Sobra {spritePreview.remainderX}×{spritePreview.remainderY} px
                  </span>
                </span>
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
            disabled={!image || Boolean(spritePreview?.error)}
            onClick={onOpenExportModal}
            title="Exportar (Ctrl+E)"
          >
            <Download size={13} />
            <span>Exportar</span>
          </button>
        </>
      )}

      {activeTool === "trim" && (
        <>
          <div className="options-tool-badge">
            <Scan size={14} />
            <span>Menor área</span>
          </div>

          <div className="bar-divider" />

          <div className="options-fields">
            <ScrubNumberInput
              label="Limiar alfa"
              value={trim.alphaThreshold}
              min={0}
              max={254}
              title="Limiar de opacidade"
              onChange={(v) => updateTrim({ alphaThreshold: v })}
            />
            <ScrubNumberInput
              label="Margem"
              value={trim.margin}
              min={0}
              title="Margem externa"
              onChange={(v) => updateTrim({ margin: v })}
            />
          </div>

          <label className="inline-check" title="Salvar posições em JSON">
            <input
              type="checkbox"
              checked={trim.saveJson}
              onChange={(e) => updateTrim({ saveJson: e.target.checked })}
            />
            <span>Salvar JSON</span>
          </label>

          {image && (
            <>
              <div className="bar-divider" />
              <span className="options-summary">
                {trimPreviewLoading
                  ? "Calculando..."
                  : trimPreviewBounds
                    ? `${trimPreviewBounds.width}×${trimPreviewBounds.height} px em (${trimPreviewBounds.x}, ${trimPreviewBounds.y})`
                    : "Nenhum pixel visível"}
              </span>
            </>
          )}

          <div className="bar-spacer" />

          <button
            type="button"
            className="btn-flat btn-accent-solid"
            disabled={!image || !trimPreviewBounds}
            onClick={onOpenExportModal}
            title="Exportar (Ctrl+E)"
          >
            <Download size={13} />
            <span>Exportar</span>
          </button>
        </>
      )}

      {activeTool === "hand" && (
        <>
          <div className="options-tool-badge">
            <Hand size={14} />
            <span>Mover tela</span>
          </div>

          <div className="bar-divider" />

          <div className="options-actions">
            <button
              type="button"
              className="btn-flat"
              onClick={fitToScreen}
              disabled={!image}
              title="Ajustar à tela"
            >
              <Maximize2 size={13} />
              <span>Ajustar à tela</span>
            </button>
            <button
              type="button"
              className="btn-flat"
              onClick={zoomTo100}
              disabled={!image}
              title="Zoom 100%"
            >
              <span>100%</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
};
