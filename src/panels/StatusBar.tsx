import React from "react";
import { useEditorStore } from "../store/useEditorStore";
import { getOrientedSize } from "../tools/rectangle/rectMath";

export const StatusBar: React.FC = () => {
  const image = useEditorStore((s) => s.image);
  const rotation = useEditorStore((s) => s.rotation);
  const zoom = useEditorStore((s) => s.zoom);
  const selection = useEditorStore((s) => s.selection);
  const cursorPos = useEditorStore((s) => s.cursorPos);

  const oriented = image
    ? getOrientedSize(image.width, image.height, rotation)
    : null;

  return (
    <footer className="statusbar">
      <div className="status-item">
        {image ? (
          <>
            <strong>{image.fileName}</strong>
            <span className="muted">
              ({oriented?.width} × {oriented?.height} px • {image.format}
              {rotation !== 0 ? ` • ${rotation}°` : ""})
            </span>
          </>
        ) : (
          <span className="muted">Nenhuma imagem aberta</span>
        )}
      </div>

      <div className="status-right">
        <span className="status-item">
          Cursor:{" "}
          <code>
            {cursorPos ? `${cursorPos.x}, ${cursorPos.y}` : "—"}
          </code>
        </span>
        <span className="status-item">
          Seleção:{" "}
          <code>
            {selection
              ? `${selection.width} × ${selection.height} (${selection.x}, ${selection.y})`
              : "—"}
          </code>
        </span>
        <span className="status-item">
          Zoom: <code>{Math.round(zoom * 100)}%</code>
        </span>
      </div>
    </footer>
  );
};
