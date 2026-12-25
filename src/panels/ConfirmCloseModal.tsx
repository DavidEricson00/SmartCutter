import React, { useEffect } from "react";
import { X } from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";

interface ConfirmCloseModalProps {
  onExportBeforeClose: () => void;
  onDiscardAndClose: () => void;
}

export const ConfirmCloseModal: React.FC<ConfirmCloseModalProps> = ({
  onExportBeforeClose,
  onDiscardAndClose,
}) => {
  const pendingClose = useEditorStore((s) => s.pendingClose);
  const clearPendingClose = useEditorStore((s) => s.clearPendingClose);

  useEffect(() => {
    if (!pendingClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") clearPendingClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clearPendingClose, pendingClose]);

  if (!pendingClose) return null;

  const message =
    pendingClose.type === "image"
      ? `${pendingClose.fileName} tem alterações não exportadas.`
      : pendingClose.dirtyCount === 1
        ? "Há 1 imagem com alterações não exportadas."
        : `Há ${pendingClose.dirtyCount} imagens com alterações não exportadas.`;

  return (
    <div className="modal-backdrop" onMouseDown={clearPendingClose}>
      <div
        className="modal-dialog confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-close-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="confirm-close-title">Alterações não exportadas</h2>
          <button
            type="button"
            className="modal-close"
            onClick={clearPendingClose}
            aria-label="Fechar"
          >
            <X size={15} />
          </button>
        </div>

        <div className="confirm-body">
          <p>{message}</p>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn-secondary-compact"
            onClick={clearPendingClose}
          >
            Cancelar
          </button>
          <div className="modal-footer-actions">
            <button
              type="button"
              className="btn-secondary-compact btn-danger-subtle"
              onClick={onDiscardAndClose}
            >
              Descartar
            </button>
            <button
              type="button"
              className="btn-export-primary"
              onClick={onExportBeforeClose}
            >
              Exportar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
