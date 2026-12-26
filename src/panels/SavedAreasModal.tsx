import React, { useEffect, useRef, useState } from "react";
import { Check, FolderInput, Images, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { SavedArea, useEditorStore } from "../store/useEditorStore";
import { formatAreaCount, formatDeleteAreaMessage } from "./savedAreaDialog";

interface SavedAreasModalProps {
  onApplySavedArea: (area: SavedArea) => void;
  onApplySavedAreaToAll: (area: SavedArea) => void;
  onSaveAreaJson: () => void;
  onLoadAreaJson: () => void;
}

export const SavedAreasModal: React.FC<SavedAreasModalProps> = ({
  onApplySavedArea,
  onApplySavedAreaToAll,
  onSaveAreaJson,
  onLoadAreaJson,
}) => {
  const isOpen = useEditorStore((s) => s.savedAreasModalOpen);
  const savedAreas = useEditorStore((s) => s.savedAreas);
  const image = useEditorStore((s) => s.image);
  const images = useEditorStore((s) => s.images);
  const areas = useEditorStore((s) => s.areas);

  const setSavedAreasModalOpen = useEditorStore((s) => s.setSavedAreasModalOpen);
  const saveCurrentAreaToLibrary = useEditorStore((s) => s.saveCurrentAreaToLibrary);
  const renameSavedArea = useEditorStore((s) => s.renameSavedArea);
  const deleteSavedArea = useEditorStore((s) => s.deleteSavedArea);

  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [pendingDelete, setPendingDelete] = useState<SavedArea | null>(null);

  const cancelRenameRef = useRef(false);
  const cancelDeleteBtnRef = useRef<HTMLButtonElement>(null);

  // Reset modal transient state ONLY when the modal opens/closes
  useEffect(() => {
    if (!isOpen) return;
    setNewName(image ? image.stem : "");
    setEditingId(null);
    setPendingDelete(null);
  }, [image, isOpen]);

  // Focus "Cancelar" button by default in delete confirmation so Enter doesn't accidentally delete
  useEffect(() => {
    if (pendingDelete) {
      cancelDeleteBtnRef.current?.focus();
    }
  }, [pendingDelete]);

  // Layered Escape handling: delete confirm -> rename -> modal
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (pendingDelete) {
        e.preventDefault();
        setPendingDelete(null);
        return;
      }
      if (editingId) {
        e.preventDefault();
        cancelRenameRef.current = true;
        setEditingId(null);
        return;
      }
      setSavedAreasModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingId, isOpen, pendingDelete, setSavedAreasModalOpen]);

  if (!isOpen) return null;

  const hasSelection = Boolean(image && areas.length > 0);

  const handleSaveCurrent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasSelection) return;
    saveCurrentAreaToLibrary(newName);
    setNewName("");
  };

  const startRename = (area: SavedArea) => {
    cancelRenameRef.current = false;
    setEditingId(area.id);
    setEditName(area.name);
  };

  const commitRename = (id: string) => {
    if (cancelRenameRef.current) {
      cancelRenameRef.current = false;
      return;
    }
    if (editName.trim()) {
      renameSavedArea(id, editName);
    }
    setEditingId(null);
  };

  const cancelRename = () => {
    cancelRenameRef.current = true;
    setEditingId(null);
  };

  const handleConfirmDelete = () => {
    if (!pendingDelete) return;
    deleteSavedArea(pendingDelete.id);
    setPendingDelete(null);
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={() => {
        if (!pendingDelete) setSavedAreasModalOpen(false);
      }}
    >
      <div
        className="modal-dialog saved-areas-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="saved-areas-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="saved-areas-title">Áreas salvas</h2>
          <button
            type="button"
            className="modal-close"
            onClick={() => setSavedAreasModalOpen(false)}
            aria-label="Fechar"
          >
            <X size={15} />
          </button>
        </div>

        <div className="saved-areas-body">
          <form className="saved-areas-add" onSubmit={handleSaveCurrent}>
            <input
              type="text"
              value={newName}
              disabled={!hasSelection}
              placeholder={
                hasSelection
                  ? areas.length > 1
                    ? `Nome do conjunto (${areas.length} áreas)`
                    : "Nome da área atual"
                  : "Desenhe uma seleção para salvar"
              }
              onChange={(e) => setNewName(e.target.value)}
            />
            <button
              type="submit"
              className="btn-export-primary"
              disabled={!hasSelection}
              title="Salvar seleção atual"
            >
              <Plus size={14} />
              <span>Salvar</span>
            </button>
          </form>

          {savedAreas.length === 0 ? (
            <div className="saved-areas-empty">Nenhuma área salva ainda.</div>
          ) : (
            <div className="saved-areas-list">
              {savedAreas.map((area) => {
                const isEditing = editingId === area.id;
                const first = area.areas[0];
                const metaText =
                  area.areas.length === 1 && first
                    ? `1 área, ${first.width}×${first.height} em (${first.x}, ${first.y}), origem ${area.sourceWidth}×${area.sourceHeight}`
                    : `${formatAreaCount(area.areas.length)}, origem ${area.sourceWidth}×${area.sourceHeight}`;

                return (
                  <div key={area.id} className="saved-area-row">
                    <div className="saved-area-info">
                      {isEditing ? (
                        <input
                          type="text"
                          className="saved-area-rename-input"
                          autoFocus
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === "Enter") {
                              e.preventDefault();
                              commitRename(area.id);
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              cancelRename();
                            }
                          }}
                          onBlur={() => commitRename(area.id)}
                        />
                      ) : (
                        <div className="saved-area-name">{area.name}</div>
                      )}
                      <div className="saved-area-meta">{metaText}</div>
                    </div>

                    <div className="saved-area-actions">
                      <button
                        type="button"
                        className="btn-flat btn-accent-subtle"
                        disabled={!image}
                        onClick={() => {
                          setSavedAreasModalOpen(false);
                          onApplySavedArea(area);
                        }}
                        title="Aplicar na imagem atual"
                      >
                        Aplicar
                      </button>

                      {images.length > 1 && (
                        <button
                          type="button"
                          className="btn-flat"
                          onClick={() => {
                            setSavedAreasModalOpen(false);
                            onApplySavedAreaToAll(area);
                          }}
                          title="Aplicar em todas as imagens abertas"
                        >
                          <Images size={13} />
                        </button>
                      )}

                      {isEditing ? (
                        <button
                          type="button"
                          className="btn-flat"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => commitRename(area.id)}
                          title="Confirmar nome (Enter)"
                        >
                          <Check size={13} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-flat"
                          onClick={() => startRename(area)}
                          title="Renomear"
                        >
                          <Pencil size={13} />
                        </button>
                      )}

                      <button
                        type="button"
                        className="btn-flat"
                        onClick={() => setPendingDelete(area)}
                        title="Excluir"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <div className="modal-footer-actions">
            <button
              type="button"
              className="btn-secondary-compact"
              disabled={!hasSelection}
              onClick={() => {
                setSavedAreasModalOpen(false);
                onSaveAreaJson();
              }}
              title="Salvar em arquivo JSON"
            >
              <Save size={13} />
              <span>Salvar JSON</span>
            </button>
            <button
              type="button"
              className="btn-secondary-compact"
              onClick={() => {
                setSavedAreasModalOpen(false);
                onLoadAreaJson();
              }}
              title="Carregar de arquivo JSON"
            >
              <FolderInput size={13} />
              <span>Carregar JSON</span>
            </button>
          </div>
          <button
            type="button"
            className="btn-secondary-compact"
            onClick={() => setSavedAreasModalOpen(false)}
          >
            Fechar
          </button>
        </div>
      </div>

      {pendingDelete && (
        <div
          className="modal-backdrop modal-backdrop-nested"
          onMouseDown={(e) => {
            e.stopPropagation();
            setPendingDelete(null);
          }}
        >
          <div
            className="modal-dialog confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-delete-area-title"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 id="confirm-delete-area-title">Excluir área salva</h2>
              <button
                type="button"
                className="modal-close"
                onClick={() => setPendingDelete(null)}
                aria-label="Cancelar"
              >
                <X size={15} />
              </button>
            </div>
            <div className="confirm-body">
              <p>{formatDeleteAreaMessage(pendingDelete)}</p>
            </div>
            <div className="modal-footer">
              <button
                ref={cancelDeleteBtnRef}
                type="button"
                className="btn-secondary-compact"
                onClick={() => setPendingDelete(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-secondary-compact btn-danger-subtle"
                onClick={handleConfirmDelete}
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
