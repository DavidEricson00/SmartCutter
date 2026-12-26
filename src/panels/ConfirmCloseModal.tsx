import React, { useEffect } from "react";
import { X } from "lucide-react";
import { useT } from "../i18n";
import { useEditorStore } from "../store/useEditorStore";

interface ConfirmCloseModalProps {
  onExportCurrent: () => void;
  onDiscardCurrent: () => void;
  onDiscardAll: () => void;
}

export const ConfirmCloseModal: React.FC<ConfirmCloseModalProps> = ({
  onExportCurrent,
  onDiscardCurrent,
  onDiscardAll,
}) => {
  const t = useT();
  const closeQueue = useEditorStore((s) => s.closeQueue);
  const images = useEditorStore((s) => s.images);
  const cancelCloseQueue = useEditorStore((s) => s.cancelCloseQueue);

  const visible = Boolean(closeQueue && !closeQueue.awaitingExport);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancelCloseQueue();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cancelCloseQueue, visible]);

  if (!visible || !closeQueue || closeQueue.queue.length === 0) return null;

  const currentPath = closeQueue.queue[0];
  const currentImg = images.find((i) => i.path === currentPath);
  const fileName =
    currentImg?.fileName ?? currentPath.split(/[/\\]/).pop() ?? "Image";
  const showProgress = closeQueue.total > 1;
  const showDiscardAll = closeQueue.mode === "app" && closeQueue.queue.length > 1;

  return (
    <div className="modal-backdrop" onMouseDown={cancelCloseQueue}>
      <div
        className="modal-dialog confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-close-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="confirm-title-row">
            <h2 id="confirm-close-title">{t("closeConfirm.title")}</h2>
            {showProgress && (
              <span className="confirm-progress">
                {t("closeConfirm.progress", {
                  current: closeQueue.processed + 1,
                  total: closeQueue.total,
                })}
              </span>
            )}
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={cancelCloseQueue}
            aria-label={t("common.cancel")}
          >
            <X size={15} />
          </button>
        </div>

        <div className="confirm-body">
          <p>{t("closeConfirm.message", { name: fileName })}</p>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn-secondary-compact"
            onClick={cancelCloseQueue}
          >
            {t("common.cancel")}
          </button>
          <div className="modal-footer-actions">
            {showDiscardAll && (
              <button
                type="button"
                className="btn-secondary-compact btn-danger-subtle"
                onClick={onDiscardAll}
              >
                {t("closeConfirm.discardAll")}
              </button>
            )}
            <button
              type="button"
              className="btn-secondary-compact btn-danger-subtle"
              onClick={onDiscardCurrent}
            >
              {t("closeConfirm.discard")}
            </button>
            <button
              type="button"
              className="btn-export-primary"
              onClick={onExportCurrent}
            >
              {t("common.export")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
