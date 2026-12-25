import React from "react";
import { AlertTriangle, Plus, X } from "lucide-react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { doesRectFitSize, useEditorStore } from "../store/useEditorStore";

interface ThumbnailStripProps {
  onAddImages: () => void;
}

export const ThumbnailStrip: React.FC<ThumbnailStripProps> = ({ onAddImages }) => {
  const images = useEditorStore((s) => s.images);
  const activeImageIndex = useEditorStore((s) => s.activeImageIndex);
  const keepArea = useEditorStore((s) => s.keepArea);
  const selection = useEditorStore((s) => s.selection);

  const selectImageIndex = useEditorStore((s) => s.selectImageIndex);
  const removeImageAt = useEditorStore((s) => s.removeImageAt);

  if (images.length <= 1) return null;

  return (
    <div className="thumb-strip" role="tablist" aria-label="Imagens abertas">
      {images.map((img, idx) => {
        const isActive = idx === activeImageIndex;
        const outOfBounds =
          keepArea &&
          selection !== null &&
          !doesRectFitSize(selection, { width: img.width, height: img.height });

        return (
          <div
            key={img.path}
            className={`thumb-item${isActive ? " is-active" : ""}${
              outOfBounds ? " is-warning" : ""
            }`}
            role="tab"
            aria-selected={isActive}
            onClick={() => selectImageIndex(idx)}
            title={
              outOfBounds
                ? `${img.fileName} (${img.width}×${img.height}) — a área fixa não cabe nesta imagem`
                : `${img.fileName} (${img.width}×${img.height})`
            }
          >
            <img
              src={convertFileSrc(img.path)}
              alt={img.fileName}
              className="thumb-img"
              draggable={false}
            />
            <span className="thumb-name">{img.fileName}</span>
            {outOfBounds && (
              <span className="thumb-warn-badge" aria-label="Área não cabe">
                <AlertTriangle size={11} />
              </span>
            )}
            <button
              type="button"
              className="thumb-close"
              aria-label={`Fechar ${img.fileName}`}
              onClick={(e) => {
                e.stopPropagation();
                removeImageAt(idx);
              }}
            >
              <X size={11} />
            </button>
          </div>
        );
      })}

      <button
        type="button"
        className="thumb-add-btn"
        onClick={onAddImages}
        title="Adicionar mais imagens"
        aria-label="Adicionar mais imagens"
      >
        <Plus size={15} />
      </button>
    </div>
  );
};
