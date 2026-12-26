import React from "react";
import { Grid3x3, Hand, Scan, SquareDashed } from "lucide-react";
import { useT } from "../i18n";
import { ActiveTool, useEditorStore } from "../store/useEditorStore";

export const ToolRail: React.FC = () => {
  const t = useT();
  const activeTool = useEditorStore((s) => s.activeTool);
  const toolRailWidth = useEditorStore((s) => s.toolRailWidth);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);

  const showLabels = toolRailWidth >= 104;

  const tools: Array<{
    id: ActiveTool;
    label: string;
    shortLabel: string;
    shortcut: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "rectangle",
      label: t("tool.rectangle"),
      shortLabel: t("tool.rectangle.short"),
      shortcut: "M",
      icon: <SquareDashed size={17} strokeWidth={1.75} />,
    },
    {
      id: "sprite",
      label: t("tool.sprite"),
      shortLabel: t("tool.sprite.short"),
      shortcut: "G",
      icon: <Grid3x3 size={17} strokeWidth={1.75} />,
    },
    {
      id: "trim",
      label: t("tool.trim"),
      shortLabel: t("tool.trim.short"),
      shortcut: "T",
      icon: <Scan size={17} strokeWidth={1.75} />,
    },
    {
      id: "hand",
      label: t("tool.hand"),
      shortLabel: t("tool.hand.short"),
      shortcut: t("tool.hand.shortcut"),
      icon: <Hand size={17} strokeWidth={1.75} />,
    },
  ];

  return (
    <nav
      className={`tool-rail${showLabels ? " is-expanded" : ""}`}
      style={{ width: `${toolRailWidth}px` }}
      aria-label={t("tools.aria")}
    >
      {tools.map((tool) => {
        const isActive = activeTool === tool.id;
        const tooltip = `${tool.label} (${tool.shortcut})`;
        return (
          <button
            key={tool.id}
            type="button"
            className={`tool-btn${isActive ? " is-active" : ""}`}
            onClick={() => setActiveTool(tool.id)}
            title={tooltip}
            aria-label={tooltip}
            aria-pressed={isActive}
          >
            <span className="tool-btn-icon">{tool.icon}</span>
            {showLabels && <span className="tool-btn-label">{tool.shortLabel}</span>}
          </button>
        );
      })}
    </nav>
  );
};
