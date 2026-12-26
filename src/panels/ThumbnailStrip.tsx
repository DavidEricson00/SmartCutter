import React, { useState } from "react";
import { AlertTriangle, Plus, X } from "lucide-react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { useT } from "../i18n";
import {
  doesRectFitSize,
  isDocDirty,
  useEditorStore,
} from "../store/useEditorStore";

interface ThumbnailStripProps {
  onAddImages: () => void;
}

export const ThumbnailStrip: React.FC<ThumbnailStripProps> = ({ onAddImages }) => {
  const t = useT();
  const images = useEditorStore((s) => s.images);
  const docStates = useEditorStore((s) => s.docStates);
  const activeImageIndex = useEditorStore((s) => s.activeImageIndex);
  const keepArea = useEditorStore((s) => s.keepArea);
  const selection = useEditorStore((s) => s.selection);

  const selectImageIndex = useEditorStore((s) => s.selectImageIndex);
  const reorderImages = useEditorStore((s) => s.reorderImages);
  const requestCloseImage = useEditorStore((s) => s.requestCloseImage);
  const thumbStripHeight = useEditorStore((s) => s.thumbStripHeight);

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  if (images.length === 0) return null;

  return (
    <div
      className="thumb-strip"
      style={
        {
          height: `${thumbStripHeight}px`,
          "--thumb-strip-height": `${thumbStripHeight}px`,
        } as React.CSSProperties
      }
      role="tablist"
      aria-label={t("thumbs.aria")}
    >
      {images.map((img, idx) => {
        const isActive = idx === activeImageIndex;
        const dirty = isDocDirty(docStates[img.path]);
        const outOfBounds =
          keepArea &&
          selection !== null &&
          !doesRectFitSize(selection, { width: img.width, height: img.height });

        return (
          <div
            key={img.path}
            draggable
            onDragStart={(e) => {
              setDragIndex(idx);
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", String(idx));
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (overIndex !== idx) setOverIndex(idx);
            }}
            onDragLeave={() => {
              if (overIndex === idx) setOverIndex(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragIndex !== null && dragIndex !== idx) {
                reorderImages(dragIndex, idx);
              }
              setDragIndex(null);
              setOverIndex(null);
            }}
            onDragEnd={() => {
              setDragIndex(null);
              setOverIndex(null);
            }}
            className={`thumb-item${isActive ? " is-active" : ""}${
              outOfBounds ? " is-warning" : ""
            }${overIndex === idx && dragIndex !== idx ? " is-drag-over" : ""}`}
            role="tab"
            aria-selected={isActive}
            onClick={() => selectImageIndex(idx)}
            title={img.fileName}
          >
            <img
              src={convertFileSrc(img.path)}
              alt={img.fileName}
              className="thumb-img"
              draggable={false}
            />
            <span className="thumb-name">
              {dirty && <span className="thumb-dirty-dot" aria-label={t("thumbs.dirty")} />}
              {img.fileName}
            </span>
            {outOfBounds && (
              <span className="thumb-warn-badge" title={t("thumbs.outOfBounds")}>
                <AlertTriangle size={11} />
              </span>
            )}
            <button
              type="button"
              className="thumb-close"
              title={t("thumbs.close")}
              aria-label={t("thumbs.closeAria", { name: img.fileName })}
              onClick={(e) => {
                e.stopPropagation();
                requestCloseImage(idx);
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
        title={t("thumbs.add")}
        aria-label={t("thumbs.addAria")}
      >
        <Plus size={15} />
      </button>
    </div>
  );
};
