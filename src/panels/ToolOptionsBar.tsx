import React, { useMemo } from "react";
import {
  AlertTriangle,
  Grid3x3,
  Hand,
  Layers,
  Maximize,
  Maximize2,
  Scan,
  SquareDashed,
  X,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { clampRectToBounds, getOrientedSize } from "../tools/rectangle/rectMath";
import { computeSpriteGridPreview } from "../tools/sprite/spriteMath";

interface ToolOptionsBarProps {
  onPickCommonBoxFiles: () => void;
}

export const ToolOptionsBar: React.FC<ToolOptionsBarProps> = ({
  onPickCommonBoxFiles,
}) => {
  const image = useEditorStore((s) => s.image);
  const activeTool = useEditorStore((s) => s.activeTool);
  const rotation = useEditorStore((s) => s.rotation);
  const selection = useEditorStore((s) => s.selection);
  const sprite = useEditorStore((s) => s.sprite);
  const trim = useEditorStore((s) => s.trim);
  const trimPreviewBounds = useEditorStore((s) => s.trimPreviewBounds);
  const trimPreviewLoading = useEditorStore((s) => s.trimPreviewLoading);

  const setSelection = useEditorStore((s) => s.setSelection);
  const updateSprite = useEditorStore((s) => s.updateSprite);
  const updateTrim = useEditorStore((s) => s.updateTrim);
  const fitToScreen = useEditorStore((s) => s.fitToScreen);
  const zoomTo100 = useEditorStore((s) => s.zoomTo100);

  const orientedSize = image
    ? getOrientedSize(image.width, image.height, rotation)
    : null;

  const spritePreview = useMemo(() => {
    if (!orientedSize || activeTool !== "sprite") return null;
    return computeSpriteGridPreview(orientedSize.width, orientedSize.height, sprite);
  }, [activeTool, orientedSize, sprite]);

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

          <div className="options-actions">
            <button
              type="button"
              className="btn-flat"
              onClick={selectFullImage}
              disabled={!image}
              title="Selecionar toda a imagem"
            >
              <Maximize size={13} />
              <span>Selecionar tudo</span>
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
          </div>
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

            <label className="inline-field" title="Margem externa nas bordas da imagem (px)">
              <span>Margem</span>
              <input
                type="number"
                min={0}
                value={sprite.margin}
                onChange={(e) =>
                  updateSprite({ margin: parseNonNegInt(e.target.value, 0) })
                }
              />
            </label>
            <label className="inline-field" title="Espaçamento entre células (px)">
              <span>Espaço</span>
              <input
                type="number"
                min={0}
                value={sprite.spacing}
                onChange={(e) =>
                  updateSprite({ spacing: parseNonNegInt(e.target.value, 0) })
                }
              />
            </label>
            <label className="inline-field" title="Deslocamento inicial em X (px)">
              <span>DX</span>
              <input
                type="number"
                min={0}
                value={sprite.offsetX}
                onChange={(e) =>
                  updateSprite({ offsetX: parseNonNegInt(e.target.value, 0) })
                }
              />
            </label>
            <label className="inline-field" title="Deslocamento inicial em Y (px)">
              <span>DY</span>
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

          <div className="bar-divider" />

          <label
            className="inline-check"
            title="Ignorar células totalmente transparentes ao exportar"
          >
            <input
              type="checkbox"
              checked={sprite.skipEmpty}
              onChange={(e) => updateSprite({ skipEmpty: e.target.checked })}
            />
            <span>Ignorar vazias</span>
          </label>

          {spritePreview && !spritePreview.error && (
            <>
              <div className="bar-divider" />
              <span className="options-summary">
                {spritePreview.columns}×{spritePreview.rows} ({spritePreview.cells.length} cél.,{" "}
                {spritePreview.cellWidth}×{spritePreview.cellHeight} px)
              </span>
              {!spritePreview.isExact && (
                <span
                  className="options-warning"
                  title={`A imagem não divide exatamente: sobram ${spritePreview.remainderX} px na horizontal e ${spritePreview.remainderY} px na vertical.`}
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
            <span className="options-warning" title={spritePreview.error}>
              <AlertTriangle size={12} />
              <span>{spritePreview.error}</span>
            </span>
          )}
        </>
      )}

      {activeTool === "trim" && (
        <>
          <div className="options-tool-badge" title="Ferramenta ativa: Menor Área e Caixa Comum (T)">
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
            title="Salvar arquivo JSON com a posição original (X, Y, L, A) de cada corte"
          >
            <input
              type="checkbox"
              checked={trim.saveJson}
              onChange={(e) => updateTrim({ saveJson: e.target.checked })}
            />
            <span>Salvar JSON</span>
          </label>

          <div className="bar-divider" />

          <button
            type="button"
            className={`btn-flat${trim.commonBoxFiles.length > 0 ? " is-toggled" : ""}`}
            onClick={onPickCommonBoxFiles}
            title="Escolher várias camadas/imagens para cortar com a mesma caixa comum alinhada"
          >
            <Layers size={13} />
            <span>
              {trim.commonBoxFiles.length > 0
                ? `Caixa comum (${trim.commonBoxFiles.length})`
                : "Caixa comum..."}
            </span>
          </button>

          {trim.commonBoxFiles.length > 0 && (
            <button
              type="button"
              className="btn-flat"
              onClick={() => updateTrim({ commonBoxFiles: [] })}
              title="Limpar seleção de imagens da caixa comum"
            >
              <X size={13} />
              <span>Limpar lote</span>
            </button>
          )}

          {image && trim.commonBoxFiles.length === 0 && (
            <>
              <div className="bar-divider" />
              <span className="options-summary">
                {trimPreviewLoading
                  ? "Calculando limite..."
                  : trimPreviewBounds
                    ? `Limite: ${trimPreviewBounds.width}×${trimPreviewBounds.height} px em (${trimPreviewBounds.x}, ${trimPreviewBounds.y})`
                    : "Nenhum pixel visível"}
              </span>
            </>
          )}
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
