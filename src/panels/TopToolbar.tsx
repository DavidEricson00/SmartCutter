import React from "react";
import {
  FlipHorizontal2,
  FlipVertical2,
  FolderOpen,
  RotateCcw,
  RotateCw,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";

interface TopToolbarProps {
  onOpenImage: () => void;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({ onOpenImage }) => {
  const image = useEditorStore((s) => s.image);
  const flipH = useEditorStore((s) => s.flipH);
  const flipV = useEditorStore((s) => s.flipV);

  const rotateLeft = useEditorStore((s) => s.rotateLeft);
  const rotateRight = useEditorStore((s) => s.rotateRight);
  const flipHorizontal = useEditorStore((s) => s.flipHorizontal);
  const flipVertical = useEditorStore((s) => s.flipVertical);

  return (
    <header className="top-bar">
      <div className="bar-group">
        <button
          type="button"
          className="btn-flat btn-open"
          onClick={onOpenImage}
          title="Abrir imagem (Ctrl+O)"
        >
          <FolderOpen size={14} />
          <span>Abrir imagem</span>
        </button>
      </div>

      <div className="bar-divider" />

      <div className="bar-group" aria-label="Transformações da imagem">
        <button
          type="button"
          className="btn-flat"
          onClick={rotateLeft}
          disabled={!image}
          title="Girar 90° anti-horário (sem perda)"
        >
          <RotateCcw size={14} />
          <span>-90°</span>
        </button>
        <button
          type="button"
          className="btn-flat"
          onClick={rotateRight}
          disabled={!image}
          title="Girar 90° horário (sem perda)"
        >
          <RotateCw size={14} />
          <span>+90°</span>
        </button>
        <button
          type="button"
          className={`btn-flat${flipH ? " is-toggled" : ""}`}
          onClick={flipHorizontal}
          disabled={!image}
          aria-pressed={flipH}
          title="Inverter horizontalmente (espelhar)"
        >
          <FlipHorizontal2 size={14} />
          <span>Inverter H</span>
        </button>
        <button
          type="button"
          className={`btn-flat${flipV ? " is-toggled" : ""}`}
          onClick={flipVertical}
          disabled={!image}
          aria-pressed={flipV}
          title="Inverter verticalmente (espelhar)"
        >
          <FlipVertical2 size={14} />
          <span>Inverter V</span>
        </button>
      </div>

      <div className="bar-spacer" />

      <div className="app-brand" title="Smart Cutter">
        Smart Cutter
      </div>
    </header>
  );
};
