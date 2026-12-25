import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Download,
  FolderInput,
  Grid3x3,
  Hand,
  Images,
  Maximize,
  Maximize2,
  RotateCcw,
  Save,
  Scan,
  SlidersHorizontal,
  SquareDashed,
  X,
} from "lucide-react";
import { doesRectFitSize, useEditorStore } from "../store/useEditorStore";
import { clampRectToBounds, getOrientedSize } from "../tools/rectangle/rectMath";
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
  const rotation = useEditorStore((s) => s.rotation);
  const selection = useEditorStore((s) => s.selection);
  const keepArea = useEditorStore((s) => s.keepArea);
  const sprite = useEditorStore((s) => s.sprite);
  const spriteCount = useEditorStore((s) => s.spriteCount);
  const spriteCountLoading = useEditorStore((s) => s.spriteCountLoading);
  const trim = useEditorStore((s) => s.trim);
  const trimPreviewBounds = useEditorStore((s) => s.trimPreviewBounds);
  const trimPreviewLoading = useEditorStore((s) => s.trimPreviewLoading);

  const setSelection = useEditorStore((s) => s.setSelection);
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

  const rectOutOfBounds = Boolean(
    selection && orientedSize && !doesRectFitSize(selection, orientedSize)
  );

  const updateRectField = (field: "x" | "y" | "width" | "height", raw: string) => {
    if (!orientedSize) return;
    const val = Number.parseInt(raw, 10);
    if (Number.isNaN(val)) return;
    const base = selection ?? { x: 0, y: 0, width: 1, height: 1 };
    const next = {
      ...base,
      [field]: Math.max(field === "width" || field === "height" ? 1 : 0, val),
    };
    setSelection(clampRectToBounds(next, orientedSize));
  };

  const selectFullImage = () => {
    if (!orientedSize) return;
    setSelection({
      x: 0,
      y: 0,
      width: orientedSize.width,
      height: orientedSize.height,
    });
  };

  const parseNonNegInt = (raw: string, min = 0, max = 99999) => {
    const v = Number.parseInt(raw, 10);
    if (Number.isNaN(v)) return min;
    return Math.max(min, Math.min(max, v));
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

  return (
    <div className="options-bar" role="toolbar" aria-label="Opções da ferramenta">
      {activeTool === "rectangle" && (
        <>
          <div className="options-tool-badge" title="Ferramenta ativa: Seleção Retangular (M)">
            <SquareDashed size={14} />
            <span>Retângulo</span>
          </div>

          <div className="bar-divider" />

          <div className="options-fields">
            <label className="inline-field" title="Posição horizontal da seleção (px)">
              <span>X</span>
              <input
                type="number"
                min={0}
                disabled={!image}
                value={selection?.x ?? ""}
                placeholder="0"
                onChange={(e) => updateRectField("x", e.target.value)}
              />
            </label>
            <label className="inline-field" title="Posição vertical da seleção (px)">
              <span>Y</span>
              <input
                type="number"
                min={0}
                disabled={!image}
                value={selection?.y ?? ""}
                placeholder="0"
                onChange={(e) => updateRectField("y", e.target.value)}
              />
            </label>
            <label className="inline-field" title="Largura da seleção (px)">
              <span>L</span>
              <input
                type="number"
                min={1}
                disabled={!image}
                value={selection?.width ?? ""}
                placeholder="0"
                onChange={(e) => updateRectField("width", e.target.value)}
              />
            </label>
            <label className="inline-field" title="Altura da seleção (px)">
              <span>A</span>
              <input
                type="number"
                min={1}
                disabled={!image}
                value={selection?.height ?? ""}
                placeholder="0"
                onChange={(e) => updateRectField("height", e.target.value)}
              />
            </label>
          </div>

          <div className="bar-divider" />

          <label
            className="inline-check"
            title="Ao abrir ou trocar de imagem, mantém a seleção na mesma posição e tamanho"
          >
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
              onClick={selectFullImage}
              disabled={!image}
              title="Selecionar toda a imagem (Ctrl+A)"
            >
              <Maximize size={13} />
              <span>Tudo</span>
            </button>
            <button
              type="button"
              className="btn-flat"
              onClick={() => setSelection(null)}
              disabled={!selection}
              title="Limpar seleção (Esc)"
            >
              <X size={13} />
              <span>Limpar</span>
            </button>
            <button
              type="button"
              className="btn-flat"
              onClick={onSaveAreaJson}
              disabled={!image || !selection}
              title="Salvar área atual em JSON (X, Y, L, A e tamanho da imagem)"
            >
              <Save size={13} />
              <span>Salvar área</span>
            </button>
            <button
              type="button"
              className="btn-flat"
              onClick={onLoadAreaJson}
              title="Carregar área salva de um arquivo JSON"
            >
              <FolderInput size={13} />
              <span>Carregar área</span>
            </button>
          </div>

          {rectOutOfBounds && (
            <span
              className="options-warning"
              title="A área fixa ultrapassa as dimensões desta imagem"
            >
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
              title="Exportar esta mesma área em todas as imagens abertas"
            >
              <Images size={13} />
              <span>Exportar em todas ({images.length})</span>
            </button>
          )}
        </>
      )}

      {activeTool === "sprite" && (
        <>
          <div className="options-tool-badge" title="Ferramenta ativa: Grade de Sprites (G)">
            <Grid3x3 size={14} />
            <span>Sprites</span>
          </div>

          <div className="bar-divider" />

          <div className="segmented-toggle" role="group" aria-label="Modo de divisão">
            <button
              type="button"
              className={`seg-btn${sprite.mode === "cell" ? " is-active" : ""}`}
              onClick={() => updateSprite({ mode: "cell" })}
              title="Definir tamanho fixo de cada célula em pixels"
            >
              Célula
            </button>
            <button
              type="button"
              className={`seg-btn${sprite.mode === "grid" ? " is-active" : ""}`}
              onClick={() => updateSprite({ mode: "grid" })}
              title="Definir quantidade de colunas e linhas"
            >
              Col/Lin
            </button>
          </div>

          <div className="options-fields">
            {sprite.mode === "cell" ? (
              <>
                <label className="inline-field" title="Largura de cada célula (px)">
                  <span>L</span>
                  <input
                    type="number"
                    min={1}
                    value={sprite.cellWidth}
                    onChange={(e) =>
                      updateSprite({ cellWidth: parseNonNegInt(e.target.value, 1) })
                    }
                  />
                </label>
                <label className="inline-field" title="Altura de cada célula (px)">
                  <span>A</span>
                  <input
                    type="number"
                    min={1}
                    value={sprite.cellHeight}
                    onChange={(e) =>
                      updateSprite({ cellHeight: parseNonNegInt(e.target.value, 1) })
                    }
                  />
                </label>
              </>
            ) : (
              <>
                <label className="inline-field" title="Número de colunas">
                  <span>Col</span>
                  <input
                    type="number"
                    min={1}
                    value={sprite.columns}
                    onChange={(e) =>
                      updateSprite({ columns: parseNonNegInt(e.target.value, 1) })
                    }
                  />
                </label>
                <label className="inline-field" title="Número de linhas">
                  <span>Lin</span>
                  <input
                    type="number"
                    min={1}
                    value={sprite.rows}
                    onChange={(e) =>
                      updateSprite({ rows: parseNonNegInt(e.target.value, 1) })
                    }
                  />
                </label>
              </>
            )}
          </div>

          <div className="popover-anchor" ref={advRef}>
            <button
              type="button"
              className={`btn-flat${advOpen ? " is-toggled" : ""}`}
              onClick={() => setAdvOpen((v) => !v)}
              title="Margem, espaçamento, deslocamento inicial e ignorar vazias"
            >
              <SlidersHorizontal size={13} />
              <span>Avançado</span>
            </button>

            {advOpen && (
              <div className="options-popover">
                <div className="popover-grid">
                  <label className="panel-field">
                    <span>Margem (px)</span>
                    <input
                      type="number"
                      min={0}
                      value={sprite.margin}
                      onChange={(e) =>
                        updateSprite({ margin: parseNonNegInt(e.target.value, 0) })
                      }
                    />
                  </label>
                  <label className="panel-field">
                    <span>Espaço (px)</span>
                    <input
                      type="number"
                      min={0}
                      value={sprite.spacing}
                      onChange={(e) =>
                        updateSprite({ spacing: parseNonNegInt(e.target.value, 0) })
                      }
                    />
                  </label>
                  <label className="panel-field">
                    <span>Desloc. X (px)</span>
                    <input
                      type="number"
                      min={0}
                      value={sprite.offsetX}
                      onChange={(e) =>
                        updateSprite({ offsetX: parseNonNegInt(e.target.value, 0) })
                      }
                    />
                  </label>
                  <label className="panel-field">
                    <span>Desloc. Y (px)</span>
                    <input
                      type="number"
                      min={0}
                      value={sprite.offsetY}
                      onChange={(e) =>
                        updateSprite({ offsetY: parseNonNegInt(e.target.value, 0) })
                      }
                    />
                  </label>
                </div>
                <label className="inline-check popover-check">
                  <input
                    type="checkbox"
                    checked={sprite.skipEmpty}
                    onChange={(e) => updateSprite({ skipEmpty: e.target.checked })}
                  />
                  <span>Ignorar células vazias</span>
                </label>
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn-flat"
            onClick={resetSprite}
            title="Voltar a grade aos valores padrão"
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
                <span
                  className="options-warning"
                  title={`A imagem não divide exatamente: sobram ${spritePreview.remainderX}×${spritePreview.remainderY} px`}
                >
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
            title="Exportar sprites para subpasta (Ctrl+E)"
          >
            <Download size={13} />
            <span>Exportar</span>
          </button>
        </>
      )}

      {activeTool === "trim" && (
        <>
          <div className="options-tool-badge" title="Ferramenta ativa: Menor Área (T)">
            <Scan size={14} />
            <span>Menor área</span>
          </div>

          <div className="bar-divider" />

          <div className="options-fields">
            <label
              className="inline-field"
              title="Limiar de opacidade (0–254): pixels com alfa acima desse valor são considerados visíveis"
            >
              <span>Limiar alfa</span>
              <input
                type="number"
                min={0}
                max={254}
                value={trim.alphaThreshold}
                onChange={(e) =>
                  updateTrim({ alphaThreshold: parseNonNegInt(e.target.value, 0, 254) })
                }
              />
            </label>
            <label className="inline-field" title="Margem extra ao redor do limite encontrado (px)">
              <span>Margem</span>
              <input
                type="number"
                min={0}
                value={trim.margin}
                onChange={(e) =>
                  updateTrim({ margin: parseNonNegInt(e.target.value, 0) })
                }
              />
            </label>
          </div>

          <label
            className="inline-check"
            title="Salvar arquivo JSON com a posição original do corte"
          >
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
                  ? "Calculando limite..."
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
            title="Exportar menor área em PNG (Ctrl+E)"
          >
            <Download size={13} />
            <span>Exportar</span>
          </button>
        </>
      )}

      {activeTool === "hand" && (
        <>
          <div className="options-tool-badge" title="Ferramenta ativa: Mover tela (H ou Espaço)">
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
              title="Ajustar imagem à tela"
            >
              <Maximize2 size={13} />
              <span>Ajustar à tela</span>
            </button>
            <button
              type="button"
              className="btn-flat"
              onClick={zoomTo100}
              disabled={!image}
              title="Visualizar em tamanho real (100%)"
            >
              <span>100%</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
};
