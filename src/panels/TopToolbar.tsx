import React from "react";
import {
  FolderOpen,
  Maximize2,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { clamp } from "../tools/rectangle/rectMath";

interface TopToolbarProps {
  onOpenImage: () => void;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({ onOpenImage }) => {
  const image = useEditorStore((s) => s.image);
  const zoom = useEditorStore((s) => s.zoom);
  const stagePos = useEditorStore((s) => s.stagePos);
  const centerModifierKey = useEditorStore((s) => s.centerModifierKey);

  const rotateLeft = useEditorStore((s) => s.rotateLeft);
  const rotateRight = useEditorStore((s) => s.rotateRight);
  const setZoomAndPos = useEditorStore((s) => s.setZoomAndPos);
  const requestFitToScreen = useEditorStore((s) => s.requestFitToScreen);
  const setCenterModifierKey = useEditorStore((s) => s.setCenterModifierKey);

  const applyZoomFactor = (factor: number) => {
    const nextZoom = clamp(zoom * factor, 0.02, 32);
    setZoomAndPos(nextZoom, stagePos);
  };

  const setZoom100 = () => {
    setZoomAndPos(1, stagePos);
  };

  return (
    <header className="toolbar">
      <div className="toolbar-group">
        <button className="btn btn-primary" onClick={onOpenImage} title="Abrir imagem">
          <FolderOpen size={15} />
          <span>Abrir imagem</span>
        </button>
      </div>

      <div className="toolbar-divider" />

      <div className="toolbar-group">
        <button
          className="btn"
          onClick={rotateLeft}
          disabled={!image}
          title="Girar 90° anti-horário (sem perda)"
        >
          <RotateCcw size={15} />
          <span>-90°</span>
        </button>
        <button
          className="btn"
          onClick={rotateRight}
          disabled={!image}
          title="Girar 90° horário (sem perda)"
        >
          <RotateCw size={15} />
          <span>+90°</span>
        </button>
      </div>

      <div className="toolbar-divider" />

      <div className="toolbar-group">
        <button
          className="btn btn-icon"
          onClick={() => applyZoomFactor(1 / 1.25)}
          disabled={!image}
          title="Diminuir zoom"
        >
          <ZoomOut size={15} />
        </button>
        <button
          className="btn"
          onClick={setZoom100}
          disabled={!image}
          title="Zoom 100%"
        >
          100%
        </button>
        <button
          className="btn"
          onClick={requestFitToScreen}
          disabled={!image}
          title="Ajustar à tela"
        >
          <Maximize2 size={14} />
          <span>Ajustar</span>
        </button>
        <button
          className="btn btn-icon"
          onClick={() => applyZoomFactor(1.25)}
          disabled={!image}
          title="Aumentar zoom"
        >
          <ZoomIn size={15} />
        </button>
      </div>

      <div className="toolbar-spacer" />

      <div className="toolbar-group" title="Se o gerenciador de janelas no Linux capturar Alt+arrastar, troque para Ctrl">
        <label className="toolbar-label" htmlFor="center-key-select">
          Centro:
        </label>
        <select
          id="center-key-select"
          className="select-compact"
          value={centerModifierKey}
          onChange={(e) =>
            setCenterModifierKey(e.target.value === "ctrl" ? "ctrl" : "alt")
          }
        >
          <option value="alt">Alt + arrastar</option>
          <option value="ctrl">Ctrl + arrastar</option>
        </select>
      </div>
    </header>
  );
};
