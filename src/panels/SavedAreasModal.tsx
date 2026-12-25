import React, { useEffect, useState } from "react";
import { Check, FolderInput, Images, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { SavedArea, useEditorStore } from "../store/useEditorStore";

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
  const selection = useEditorStore((s) => s.selection);

  const setSavedAreasModalOpen = useEditorStore((s) => s.setSavedAreasModalOpen);
  const saveCurrentAreaToLibrary = useEditorStore((s) => s.saveCurrentAreaToLibrary);
  const renameSavedArea = useEditorStore((s) => s.renameSavedArea);
  const deleteSavedArea = useEditorStore((s) => s.deleteSavedArea);

  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setNewName(image ? image.stem : "");
    setEditingId(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !editingId) {
        setSavedAreasModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingId, image, isOpen, setSavedAreasModalOpen]);

  if (!isOpen) return null;

  const handleSaveCurrent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!image || !selection) return;
    saveCurrentAreaToLibrary(newName);
    setNewName("");
  };

  const commitRename = (id: string) => {
    if (editName.trim()) {
      renameSavedArea(id, editName);
    }
    setEditingId(null);
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={() => setSavedAreasModalOpen(false)}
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
              disabled={!image || !selection}
              placeholder={
                selection
                  ? "Nome da área atual"
                  : "Desenhe uma seleção para salvar"
              }
              onChange={(e) => setNewName(e.target.value)}
            />
            <button
              type="submit"
              className="btn-export-primary"
              disabled={!image || !selection}
              title="Salvar área atual"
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
                            if (e.key === "Enter") commitRename(area.id);
                            if (e.key === "Escape") setEditingId(null);
                          }}
                          onBlur={() => commitRename(area.id)}
                        />
                      ) : (
                        <div className="saved-area-name">{area.name}</div>
                      )}
                      <div className="saved-area-meta">
                        {area.width}×{area.height} em ({area.x}, {area.y}), origem{" "}
                        {area.sourceWidth}×{area.sourceHeight}
                      </div>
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
                          onClick={() => commitRename(area.id)}
                          title="Confirmar nome"
                        >
                          <Check size={13} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-flat"
                          onClick={() => {
                            setEditingId(area.id);
                            setEditName(area.name);
                          }}
                          title="Renomear"
                        >
                          <Pencil size={13} />
                        </button>
                      )}

                      <button
                        type="button"
                        className="btn-flat"
                        onClick={() => deleteSavedArea(area.id)}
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
              disabled={!image || !selection}
              onClick={() => {
                setSavedAreasModalOpen(false);
                onSaveAreaJson();
              }}
              title="Salvar área em arquivo JSON"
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
              title="Carregar área de arquivo JSON"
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
    </div>
  );
};
