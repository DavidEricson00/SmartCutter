import React, { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { useT } from "../i18n";
import { useEditorStore } from "../store/useEditorStore";
import { getOrientedSize } from "../tools/rectangle/rectMath";

interface MenuBarProps {
  onOpenImages: () => void;
  onPasteImage: () => void;
  onCopyCrop: () => void;
  onCloseActiveImage: () => void;
  onOpenExportModal: () => void;
  onQuickExport: () => void;
  onRepeatLastCrop: () => void;
  onSaveAreaJson: () => void;
  onLoadAreaJson: () => void;
}

type MenuId = "arquivo" | "editar" | "imagem" | "exibir" | "ajuda";

export const MenuBar: React.FC<MenuBarProps> = ({
  onOpenImages,
  onPasteImage,
  onCopyCrop,
  onCloseActiveImage,
  onOpenExportModal,
  onQuickExport,
  onRepeatLastCrop,
  onSaveAreaJson,
  onLoadAreaJson,
}) => {
  const t = useT();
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
  const pixelArtMode = useEditorStore((s) => s.pixelArtMode);

  const setSelection = useEditorStore((s) => s.setSelection);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const setKeepArea = useEditorStore((s) => s.setKeepArea);
  const setPixelArtMode = useEditorStore((s) => s.setPixelArtMode);
  const setSavedAreasModalOpen = useEditorStore((s) => s.setSavedAreasModalOpen);
  const setPreferencesModalOpen = useEditorStore((s) => s.setPreferencesModalOpen);
  const setShortcutsModalOpen = useEditorStore((s) => s.setShortcutsModalOpen);
  const rotateRight = useEditorStore((s) => s.rotateRight);
  const rotateLeft = useEditorStore((s) => s.rotateLeft);
  const flipHorizontal = useEditorStore((s) => s.flipHorizontal);
  const flipVertical = useEditorStore((s) => s.flipVertical);
  const resetLayout = useEditorStore((s) => s.resetLayout);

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
    setSelection({ x: 0, y: 0, width: size.width, height: size.height }, true);
  };

  return (
    <header ref={barRef} className="menu-bar" role="menubar" aria-label={t("menu.mainAria")}>
      <div className="menu-items">
        <div className="menu-root">
          <button
            type="button"
            className={`menu-trigger${openMenu === "arquivo" ? " is-open" : ""}`}
            onClick={() => setOpenMenu((m) => (m === "arquivo" ? null : "arquivo"))}
            onMouseEnter={() => openMenu && setOpenMenu("arquivo")}
          >
            {t("menu.file")}
          </button>
          {openMenu === "arquivo" && (
            <div className="menu-dropdown" role="menu">
              <button
                type="button"
                className="menu-action"
                onClick={() => runAndClose(onOpenImages)}
              >
                <span>{t("menu.file.open")}</span>
                <span className="menu-shortcut">Ctrl+O</span>
              </button>
              <button
                type="button"
                className="menu-action"
                onClick={() => runAndClose(onPasteImage)}
              >
                <span>{t("menu.file.paste")}</span>
                <span className="menu-shortcut">Ctrl+V</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!image}
                onClick={() => runAndClose(onCloseActiveImage)}
              >
                <span>{t("menu.file.closeImage")}</span>
                <span className="menu-shortcut">Ctrl+W</span>
              </button>
              <div className="menu-sep" />
              <button
                type="button"
                className="menu-action"
                disabled={!image}
                onClick={() => runAndClose(onOpenExportModal)}
              >
                <span>{t("menu.file.export")}</span>
                <span className="menu-shortcut">Ctrl+E</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!image}
                onClick={() => runAndClose(onQuickExport)}
              >
                <span>{t("menu.file.quickExport")}</span>
                <span className="menu-shortcut">Ctrl+Shift+E</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!image}
                onClick={() => runAndClose(onRepeatLastCrop)}
              >
                <span>{t("menu.file.repeatLast")}</span>
                <span className="menu-shortcut">Ctrl+R</span>
              </button>
              <div className="menu-sep" />
              <button
                type="button"
                className="menu-action"
                disabled={!image || !selection}
                onClick={() => runAndClose(onSaveAreaJson)}
              >
                <span>{t("menu.file.saveAreaJson")}</span>
              </button>
              <button
                type="button"
                className="menu-action"
                onClick={() => runAndClose(onLoadAreaJson)}
              >
                <span>{t("menu.file.loadAreaJson")}</span>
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
            {t("menu.edit")}
          </button>
          {openMenu === "editar" && (
            <div className="menu-dropdown" role="menu">
              <button
                type="button"
                className="menu-action"
                disabled={!canUndo}
                onClick={() => runAndClose(undo)}
              >
                <span>{t("menu.edit.undo")}</span>
                <span className="menu-shortcut">Ctrl+Z</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!canRedo}
                onClick={() => runAndClose(redo)}
              >
                <span>{t("menu.edit.redo")}</span>
                <span className="menu-shortcut">Ctrl+Y</span>
              </button>
              <div className="menu-sep" />
              <button
                type="button"
                className="menu-action"
                disabled={!image || !selection}
                onClick={() => runAndClose(onCopyCrop)}
              >
                <span>{t("menu.edit.copyCrop")}</span>
                <span className="menu-shortcut">Ctrl+C</span>
              </button>
              <div className="menu-sep" />
              <button
                type="button"
                className="menu-action"
                disabled={!image}
                onClick={() => runAndClose(selectFullImage)}
              >
                <span>{t("menu.edit.selectAll")}</span>
                <span className="menu-shortcut">Ctrl+A</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!selection}
                onClick={() => runAndClose(() => setSelection(null, true))}
              >
                <span>{t("menu.edit.clearSelection")}</span>
                <span className="menu-shortcut">Esc</span>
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
                  <span>{t("menu.edit.keepArea")}</span>
                </span>
              </button>
              <button
                type="button"
                className="menu-action"
                onClick={() => runAndClose(() => setSavedAreasModalOpen(true))}
              >
                <span>{t("menu.edit.savedAreas")}</span>
              </button>
              <div className="menu-sep" />
              <button
                type="button"
                className="menu-action"
                onClick={() => runAndClose(() => setPreferencesModalOpen(true))}
              >
                <span>{t("menu.edit.preferences")}</span>
                <span className="menu-shortcut">Ctrl+,</span>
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
            {t("menu.image")}
          </button>
          {openMenu === "imagem" && (
            <div className="menu-dropdown" role="menu">
              <button
                type="button"
                className="menu-action"
                disabled={!image}
                onClick={() => runAndClose(rotateRight)}
              >
                <span>{t("menu.image.rotateCW")}</span>
              </button>
              <button
                type="button"
                className="menu-action"
                disabled={!image}
                onClick={() => runAndClose(rotateLeft)}
              >
                <span>{t("menu.image.rotateCCW")}</span>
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
                  <span>{t("menu.image.flipH")}</span>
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
                  <span>{t("menu.image.flipV")}</span>
                </span>
              </button>
            </div>
          )}
        </div>

        <div className="menu-root">
          <button
            type="button"
            className={`menu-trigger${openMenu === "exibir" ? " is-open" : ""}`}
            onClick={() => setOpenMenu((m) => (m === "exibir" ? null : "exibir"))}
            onMouseEnter={() => openMenu && setOpenMenu("exibir")}
          >
            {t("menu.view")}
          </button>
          {openMenu === "exibir" && (
            <div className="menu-dropdown" role="menu">
              <button
                type="button"
                className="menu-action"
                onClick={() => runAndClose(() => setPixelArtMode(!pixelArtMode))}
              >
                <span className="menu-check-label">
                  <span className="menu-check-slot">
                    {pixelArtMode && <Check size={12} />}
                  </span>
                  <span>{t("menu.view.pixelArt")}</span>
                </span>
              </button>
              <div className="menu-sep" />
              <button
                type="button"
                className="menu-action"
                onClick={() => runAndClose(resetLayout)}
              >
                <span>{t("menu.view.resetLayout")}</span>
              </button>
            </div>
          )}
        </div>

        <div className="menu-root">
          <button
            type="button"
            className={`menu-trigger${openMenu === "ajuda" ? " is-open" : ""}`}
            onClick={() => setOpenMenu((m) => (m === "ajuda" ? null : "ajuda"))}
            onMouseEnter={() => openMenu && setOpenMenu("ajuda")}
          >
            {t("menu.help")}
          </button>
          {openMenu === "ajuda" && (
            <div className="menu-dropdown" role="menu">
              <button
                type="button"
                className="menu-action"
                onClick={() => runAndClose(() => setShortcutsModalOpen(true))}
              >
                <span>{t("menu.help.shortcuts")}</span>
                <span className="menu-shortcut">F1</span>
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
