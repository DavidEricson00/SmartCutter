import React from "react";
import { Hand, Maximize, Maximize2, SquareDashed, X } from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { clampRectToBounds, getOrientedSize } from "../tools/rectangle/rectMath";

export const ToolOptionsBar: React.FC = () => {
  const image = useEditorStore((s) => s.image);
  const activeTool = useEditorStore((s) => s.activeTool);
  const rotation = useEditorStore((s) => s.rotation);
  const selection = useEditorStore((s) => s.selection);

  const setSelection = useEditorStore((s) => s.setSelection);
  const fitToScreen = useEditorStore((s) => s.fitToScreen);
  const zoomTo100 = useEditorStore((s) => s.zoomTo100);

  const orientedSize = image
    ? getOrientedSize(image.width, image.height, rotation)
    : null;

  const updateField = (field: "x" | "y" | "width" | "height", raw: string) => {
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

  return (
    <div className="options-bar" role="toolbar" aria-label="Opções da ferramenta">
      {activeTool === "rectangle" ? (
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
                onChange={(e) => updateField("x", e.target.value)}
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
                onChange={(e) => updateField("y", e.target.value)}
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
                onChange={(e) => updateField("width", e.target.value)}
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
                onChange={(e) => updateField("height", e.target.value)}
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
      ) : (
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
