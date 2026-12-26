import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useT } from "../i18n";
import { useEditorStore } from "../store/useEditorStore";
import { getOrientedSize } from "../tools/rectangle/rectMath";

interface SizeMismatchModalProps {
  onResolve: (choice: "keep" | "scale", applyToAll: boolean) => void;
}

export const SizeMismatchModal: React.FC<SizeMismatchModalProps> = ({
  onResolve,
}) => {
  const t = useT();
  const prompt = useEditorStore((s) => s.sizeMismatchPrompt);
  const images = useEditorStore((s) => s.images);
  const rotation = useEditorStore((s) => s.rotation);
  const setSizeMismatchPrompt = useEditorStore((s) => s.setSizeMismatchPrompt);

  const [applyToAll, setApplyToAll] = useState(false);

  useEffect(() => {
    if (!prompt) return;
    setApplyToAll(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSizeMismatchPrompt(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [prompt, setSizeMismatchPrompt]);

  if (!prompt || prompt.targetPaths.length === 0) return null;

  const currentPath = prompt.targetPaths[0];
  const img = images.find((i) => i.path === currentPath);
  const targetSize = img
    ? getOrientedSize(img.width, img.height, prompt.mode === "single" ? rotation : 0)
    : null;
  const fileName = img?.fileName ?? currentPath.split(/[/\\]/).pop() ?? "Image";
  const showBatchOption = prompt.mode === "batch" && prompt.targetPaths.length > 1;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={() => setSizeMismatchPrompt(null)}
    >
      <div
        className="modal-dialog confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="size-mismatch-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="size-mismatch-title">{t("mismatch.title")}</h2>
          <button
            type="button"
            className="modal-close"
            onClick={() => setSizeMismatchPrompt(null)}
            aria-label={t("common.cancel")}
          >
            <X size={15} />
          </button>
        </div>

        <div className="confirm-body">
          <p>
            {t("mismatch.message", {
              sw: prompt.area.sourceWidth,
              sh: prompt.area.sourceHeight,
              name: fileName,
              tw: targetSize?.width ?? "?",
              th: targetSize?.height ?? "?",
            })}
          </p>

          {showBatchOption && (
            <label className="inline-check mismatch-check">
              <input
                type="checkbox"
                checked={applyToAll}
                onChange={(e) => setApplyToAll(e.target.checked)}
              />
              <span>
                {t("mismatch.applyAll", { count: prompt.targetPaths.length - 1 })}
              </span>
            </label>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn-secondary-compact"
            onClick={() => setSizeMismatchPrompt(null)}
          >
            {t("common.cancel")}
          </button>
          <div className="modal-footer-actions">
            <button
              type="button"
              className="btn-secondary-compact"
              onClick={() => onResolve("keep", applyToAll)}
            >
              {t("mismatch.keep")}
            </button>
            <button
              type="button"
              className="btn-export-primary"
              onClick={() => onResolve("scale", applyToAll)}
            >
              {t("mismatch.scale")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
