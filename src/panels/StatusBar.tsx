import React from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { getOrientedSize } from "../tools/rectangle/rectMath";

export const StatusBar: React.FC = () => {
  const image = useEditorStore((s) => s.image);
  const rotation = useEditorStore((s) => s.rotation);
  const flipH = useEditorStore((s) => s.flipH);
  const flipV = useEditorStore((s) => s.flipV);
  const zoom = useEditorStore((s) => s.zoom);
  const selection = useEditorStore((s) => s.selection);
  const cursorPos = useEditorStore((s) => s.cursorPos);

  const zoomOut = useEditorStore((s) => s.zoomOut);
  const zoomIn = useEditorStore((s) => s.zoomIn);
  const zoomTo100 = useEditorStore((s) => s.zoomTo100);
  const fitToScreen = useEditorStore((s) => s.fitToScreen);

  const oriented = image
    ? getOrientedSize(image.width, image.height, rotation)
    : null;

  const transformTags: string[] = [];
  if (rotation !== 0) transformTags.push(`${rotation}°`);
  if (flipH) transformTags.push("H");
  if (flipV) transformTags.push("V");

  const zoomPercent = Math.round(zoom * 100);

  return (
    <footer className="status-bar">
      <div className="status-left">
        {image ? (
          <>
            <span className="status-filename" title={image.path}>
              {image.fileName}
            </span>
            <span className="status-meta">
              {oriented?.width} × {oriented?.height} px ({image.format}
              {transformTags.length > 0 ? `, ${transformTags.join(" ")}` : ""})
            </span>
          </>
        ) : (
          <span className="status-meta">Nenhuma imagem aberta</span>
        )}
      </div>

      <div className="status-right">
        <span className="status-readout" title="Posição do cursor na imagem">
          <span className="readout-label">Cursor</span>
          <span className="readout-value">
            {cursorPos ? `${cursorPos.x}, ${cursorPos.y}` : "—"}
          </span>
        </span>

        <span className="status-readout" title="Dimensões e origem da seleção">
          <span className="readout-label">Seleção</span>
          <span className="readout-value">
            {selection
              ? `${selection.width} × ${selection.height}`
              : "—"}
          </span>
        </span>

        <div className="status-divider" />

        <div className="zoom-controls" aria-label="Controles de zoom">
          <button
            type="button"
            className="zoom-btn"
            onClick={zoomOut}
            disabled={!image}
            title="Diminuir zoom"
            aria-label="Diminuir zoom"
          >
            <Minus size={12} />
          </button>
          <span
            className="zoom-readout"
            title="Nível de zoom atual"
            aria-live="polite"
          >
            {zoomPercent}%
          </span>
          <button
            type="button"
            className="zoom-btn"
            onClick={zoomIn}
            disabled={!image}
            title="Aumentar zoom"
            aria-label="Aumentar zoom"
          >
            <Plus size={12} />
          </button>
          <button
            type="button"
            className="zoom-text-btn"
            onClick={fitToScreen}
            disabled={!image}
            title="Ajustar imagem à tela"
          >
            <Maximize2 size={11} />
            <span>Ajustar</span>
          </button>
          <button
            type="button"
            className="zoom-text-btn"
            onClick={zoomTo100}
            disabled={!image}
            title="Zoom em tamanho real (100%)"
          >
            100%
          </button>
        </div>
      </div>
    </footer>
  );
};
