import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { ScrubNumberInput } from "../components/ScrubNumberInput";
import { useEditorStore } from "../store/useEditorStore";

export const SelectionModifyModal: React.FC = () => {
  const modal = useEditorStore((s) => s.selectionModifyModal);
  const selection = useEditorStore((s) => s.selection);
  const setSelectionModifyModal = useEditorStore((s) => s.setSelectionModifyModal);
  const adjustActiveSelectionExpand = useEditorStore(
    (s) => s.adjustActiveSelectionExpand
  );
  const setSelectionFeather = useEditorStore((s) => s.setSelectionFeather);

  const [pixels, setPixels] = useState(2);

  useEffect(() => {
    if (!modal) return;
    if (modal === "feather") {
      setPixels(selection ? Math.round(selection.feather) : 0);
    } else {
      setPixels(2);
    }
  }, [modal, selection]);

  useEffect(() => {
    if (!modal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setSelectionModifyModal(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modal, setSelectionModifyModal]);

  if (!modal) return null;

  const title =
    modal === "expand"
      ? "Expandir seleção"
      : modal === "contract"
        ? "Contrair seleção"
        : "Suavizar borda";

  const min = modal === "feather" ? 0 : 1;
  const max = 100;

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (modal === "expand") {
      adjustActiveSelectionExpand(pixels);
    } else if (modal === "contract") {
      adjustActiveSelectionExpand(-pixels);
    } else {
      setSelectionFeather(pixels);
    }
    setSelectionModifyModal(null);
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={() => setSelectionModifyModal(null)}
    >
      <form
        className="modal-dialog confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sel-modify-title"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={handleApply}
      >
        <div className="modal-header">
          <h2 id="sel-modify-title">{title}</h2>
          <button
            type="button"
            className="modal-close"
            onClick={() => setSelectionModifyModal(null)}
            aria-label="Cancelar"
          >
            <X size={15} />
          </button>
        </div>

        <div className="confirm-body">
          <ScrubNumberInput
            label="Pixels"
            value={pixels}
            min={min}
            max={max}
            title="Quantidade em pixels"
            onChange={setPixels}
          />
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn-secondary-compact"
            onClick={() => setSelectionModifyModal(null)}
          >
            Cancelar
          </button>
          <button type="submit" className="btn-export-primary">
            Aplicar
          </button>
        </div>
      </form>
    </div>
  );
};
