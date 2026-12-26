import React, { useEffect } from "react";
import { X } from "lucide-react";
import { useT } from "../i18n";
import { useEditorStore } from "../store/useEditorStore";

export const ShortcutsModal: React.FC = () => {
  const t = useT();
  const isOpen = useEditorStore((s) => s.shortcutsModalOpen);
  const setShortcutsModalOpen = useEditorStore((s) => s.setShortcutsModalOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setShortcutsModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, setShortcutsModalOpen]);

  if (!isOpen) return null;

  const sections: Array<{
    title: string;
    items: Array<{ action: string; keys: string }>;
  }> = [
    {
      title: t("shortcuts.section.file"),
      items: [
        { action: t("shortcuts.open"), keys: "Ctrl+O" },
        { action: t("shortcuts.paste"), keys: "Ctrl+V" },
        { action: t("shortcuts.copyCrop"), keys: "Ctrl+C" },
        { action: t("shortcuts.closeImage"), keys: "Ctrl+W" },
        { action: t("shortcuts.export"), keys: "Ctrl+E" },
        { action: t("shortcuts.quickExport"), keys: "Ctrl+Shift+E" },
        { action: t("shortcuts.repeat"), keys: "Ctrl+R" },
        { action: t("shortcuts.prefs"), keys: "Ctrl+," },
        { action: t("shortcuts.help"), keys: "F1" },
      ],
    },
    {
      title: t("shortcuts.section.tools"),
      items: [
        { action: t("shortcuts.toolRect"), keys: "M" },
        { action: t("shortcuts.toolSprite"), keys: "G" },
        { action: t("shortcuts.toolTrim"), keys: "T" },
        { action: t("shortcuts.toolHand"), keys: "H" },
        { action: t("shortcuts.panTemp"), keys: t("shortcuts.panTempKey") },
        { action: t("shortcuts.panMiddle"), keys: t("shortcuts.panMiddleKey") },
        { action: t("shortcuts.zoomWheel"), keys: t("shortcuts.zoomWheelKey") },
      ],
    },
    {
      title: t("shortcuts.section.selection"),
      items: [
        { action: t("shortcuts.selectAll"), keys: "Ctrl+A" },
        { action: t("shortcuts.clear"), keys: "Esc" },
        { action: t("shortcuts.deleteArea"), keys: t("shortcuts.deleteAreaKey") },
        { action: t("shortcuts.undo"), keys: "Ctrl+Z" },
        { action: t("shortcuts.redo"), keys: t("shortcuts.redoKey") },
        { action: t("shortcuts.nudge"), keys: t("shortcuts.nudgeKey") },
        { action: t("shortcuts.nudgeFast"), keys: t("shortcuts.nudgeFastKey") },
      ],
    },
    {
      title: t("shortcuts.section.mouse"),
      items: [
        { action: t("shortcuts.drawSquare"), keys: t("shortcuts.drawSquareKey") },
        { action: t("shortcuts.drawCenter"), keys: t("shortcuts.drawCenterKey") },
        {
          action: t("shortcuts.drawReposition"),
          keys: t("shortcuts.drawRepositionKey"),
        },
        { action: t("shortcuts.scrub"), keys: t("shortcuts.scrubKey") },
      ],
    },
  ];

  return (
    <div
      className="modal-backdrop"
      onMouseDown={() => setShortcutsModalOpen(false)}
    >
      <div
        className="modal-dialog shortcuts-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-modal-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="shortcuts-modal-title">{t("shortcuts.title")}</h2>
          <button
            type="button"
            className="modal-close"
            onClick={() => setShortcutsModalOpen(false)}
            aria-label={t("common.close")}
          >
            <X size={15} />
          </button>
        </div>

        <div className="shortcuts-body">
          {sections.map((section) => (
            <section key={section.title} className="shortcuts-section">
              <h3>{section.title}</h3>
              <div className="shortcuts-list">
                {section.items.map((item) => (
                  <div key={item.action} className="shortcut-row">
                    <span className="shortcut-action">{item.action}</span>
                    <kbd className="shortcut-kbd">{item.keys}</kbd>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="modal-footer">
          <span />
          <button
            type="button"
            className="btn-export-primary"
            onClick={() => setShortcutsModalOpen(false)}
          >
            {t("common.close")}
          </button>
        </div>
      </div>
    </div>
  );
};
