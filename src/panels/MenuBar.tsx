import React, { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { getOrientedSize } from "../tools/rectangle/rectMath";
import { makeRectArea } from "../tools/selection/selectionModel";

interface MenuBarProps {
  onOpenImages: () => void;
  onOpenExportModal: () => void;
  onQuickExport: () => void;
  onRepeatLastCrop: () => void;
  onSaveAreaJson: () => void;
  onLoadAreaJson: () => void;
}

type MenuId = "arquivo" | "editar" | "selecionar" | "imagem";

export const MenuBar: React.FC<MenuBarProps> = ({
  onOpenImages,
  onOpenExportModal,
  onQuickExport,
  onRepeatLastCrop,
  onSaveAreaJson,
  onLoadAreaJson,
}) => {
  const [openMenu, setOpenMenu] = useState<MenuId | null>(null);
  const barRef = useRef<HTMLElement>(null);

  const image = useEditorStore((s) => s.image);
  const rotation = useEditorStore((s) => s.rotation);
  const flipH = useEditorStore((s) => s.flipH);
  const flipV = useEditorStore((s) => s.flipV);
  const selection = useEditorStore((s) => s.selection);
  const canUndo = useEditorStore((s) => s.canUndo);
  const canRedo = useEditorStore((s) => s.canRedo);
  const keepArea = useEditorStore((s) => s.keepArea);

  const setSelection = useEditorStore((s) => s.setSelection);
  const invertActiveSelection = useEditorStore((s) => s.invertActiveSelection);
  const setSelectionModifyModal = useEditorStore((s) => s.setSelectionModifyModal);
  const eraseActiveSelection = useEditorStore((s) => s.eraseActiveSelection);
  const keepOnlyActiveSelection = useEditorStore((s) => s.keepOnlyActiveSelection);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const setKeepArea = useEditorStore((s) => s.setKeepArea);
  const setSavedAreasModalOpen = useEditorStore((s) => s.setSavedAreasModalOpen);
  const rotateRight = useEditorStore((s) => s.rotateRight);
  const rotateLeft = useEditorStore((s) => s.rotateLeft);
  const flipHorizontal = useEditorStore((s) => s.flipHorizontal);
  const flipVertical = useEditorStore((s) => s.flipVertical);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpenMenu(null);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [openMenu]);

  const runAndClose = (fn: () => void) => {
    setOpenMenu(null);
    fn();
  };

  const selectFullImage = () => {
    if (!image) return;
    const size = getOrientedSize(image.width, image.height, rotation);
    setSelection(
      makeRectArea({ x: 0, y: 0, width: size.width, height: size.height }),
      true
    );
  };

  return (
    <header ref={barRef} className="menu-bar" role="menubar" aria-label="Menu principal">
      <div className="menu-items">
        <div className="menu-root">
          <button
            type="button"
            className={`menu-trigger${openMenu === "arquivo" ? " is-open" : ""}`}
            onClick={() => setOpenMenu((m) => (m === "arquivo" ? null : "arquivo"))}
            onMouseEnter={() => openMenu && setOpenMenu("arquivo")}
          >
            Arquivo
          </button>
          {openMenu === "arquivo" && (
            <div className="menu-dropdown" role="menu">
              <button
                type="button"
                className="menu-action"
                onClick={() => runAndClose(onOpenImages)}
              >
                <span>Abrir imagem(ns)...</span>
                <span className="menu-shortcut">Ctrl+O</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!image}
                onClick={() => runAndClose(onOpenExportModal)}
              >
                <span>Exportar...</span>
                <span className="menu-shortcut">Ctrl+E</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!image}
                onClick={() => runAndClose(onQuickExport)}
              >
                <span>Exportação rápida</span>
                <span className="menu-shortcut">Ctrl+Shift+E</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!image}
                onClick={() => runAndClose(onRepeatLastCrop)}
              >
                <span>Repetir último corte</span>
                <span className="menu-shortcut">Ctrl+R</span>
              </button>
              <div className="menu-sep" />
              <button
                type="button"
                className="menu-action"
                disabled={!image || !selection}
                onClick={() => runAndClose(onSaveAreaJson)}
              >
                <span>Salvar área (JSON)...</span>
              </button>
              <button
                type="button"
                className="menu-action"
                onClick={() => runAndClose(onLoadAreaJson)}
              >
                <span>Carregar área (JSON)...</span>
              </button>
            </div>
          )}
        </div>

        <div className="menu-root">
          <button
            type="button"
            className={`menu-trigger${openMenu === "editar" ? " is-open" : ""}`}
            onClick={() => setOpenMenu((m) => (m === "editar" ? null : "editar"))}
            onMouseEnter={() => openMenu && setOpenMenu("editar")}
          >
            Editar
          </button>
          {openMenu === "editar" && (
            <div className="menu-dropdown" role="menu">
              <button
                type="button"
                className="menu-action"
                disabled={!canUndo}
                onClick={() => runAndClose(undo)}
              >
                <span>Desfazer</span>
                <span className="menu-shortcut">Ctrl+Z</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!canRedo}
                onClick={() => runAndClose(redo)}
              >
                <span>Refazer</span>
                <span className="menu-shortcut">Ctrl+Y</span>
              </button>
              <div className="menu-sep" />
              <button
                type="button"
                className="menu-action"
                disabled={!selection}
                onClick={() => runAndClose(eraseActiveSelection)}
              >
                <span>Remover seleção</span>
                <span className="menu-shortcut">Delete</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!selection}
                onClick={() => runAndClose(keepOnlyActiveSelection)}
              >
                <span>Manter só a seleção</span>
              </button>
              <div className="menu-sep" />
              <button
                type="button"
                className="menu-action"
                onClick={() => runAndClose(() => setKeepArea(!keepArea))}
              >
                <span className="menu-check-label">
                  <span className="menu-check-slot">
                    {keepArea && <Check size={12} />}
                  </span>
                  <span>Manter área ao trocar imagem</span>
                </span>
              </button>
              <button
                type="button"
                className="menu-action"
                onClick={() => runAndClose(() => setSavedAreasModalOpen(true))}
              >
                <span>Áreas salvas...</span>
              </button>
            </div>
          )}
        </div>

        <div className="menu-root">
          <button
            type="button"
            className={`menu-trigger${openMenu === "selecionar" ? " is-open" : ""}`}
            onClick={() =>
              setOpenMenu((m) => (m === "selecionar" ? null : "selecionar"))
            }
            onMouseEnter={() => openMenu && setOpenMenu("selecionar")}
          >
            Selecionar
          </button>
          {openMenu === "selecionar" && (
            <div className="menu-dropdown" role="menu">
              <button
                type="button"
                className="menu-action"
                disabled={!image}
                onClick={() => runAndClose(selectFullImage)}
              >
                <span>Tudo</span>
                <span className="menu-shortcut">Ctrl+A</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!selection}
                onClick={() => runAndClose(() => setSelection(null, true))}
              >
                <span>Desmarcar</span>
                <span className="menu-shortcut">Esc</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!selection}
                onClick={() => runAndClose(invertActiveSelection)}
              >
                <span>Inverter</span>
                <span className="menu-shortcut">Ctrl+Shift+I</span>
              </button>
              <div className="menu-sep" />
              <button
                type="button"
                className="menu-action"
                disabled={!selection}
                onClick={() => runAndClose(() => setSelectionModifyModal("expand"))}
              >
                <span>Expandir...</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!selection}
                onClick={() => runAndClose(() => setSelectionModifyModal("contract"))}
              >
                <span>Contrair...</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!selection}
                onClick={() => runAndClose(() => setSelectionModifyModal("feather"))}
              >
                <span>Suavizar...</span>
              </button>
            </div>
          )}
        </div>

        <div className="menu-root">
          <button
            type="button"
            className={`menu-trigger${openMenu === "imagem" ? " is-open" : ""}`}
            onClick={() => setOpenMenu((m) => (m === "imagem" ? null : "imagem"))}
            onMouseEnter={() => openMenu && setOpenMenu("imagem")}
          >
            Imagem
          </button>
          {openMenu === "imagem" && (
            <div className="menu-dropdown" role="menu">
              <button
                type="button"
                className="menu-action"
                disabled={!image}
                onClick={() => runAndClose(rotateRight)}
              >
                <span>Girar 90° horário</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!image}
                onClick={() => runAndClose(rotateLeft)}
              >
                <span>Girar 90° anti-horário</span>
              </button>
              <div className="menu-sep" />
              <button
                type="button"
                className="menu-action"
                disabled={!image}
                onClick={() => runAndClose(flipHorizontal)}
              >
                <span className="menu-check-label">
                  <span className="menu-check-slot">
                    {flipH && <Check size={12} />}
                  </span>
                  <span>Inverter horizontal</span>
                </span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!image}
                onClick={() => runAndClose(flipVertical)}
              >
                <span className="menu-check-label">
                  <span className="menu-check-slot">
                    {flipV && <Check size={12} />}
                  </span>
                  <span>Inverter vertical</span>
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="bar-spacer" />

      <div className="app-brand">Smart Cutter</div>
    </header>
  );
};
