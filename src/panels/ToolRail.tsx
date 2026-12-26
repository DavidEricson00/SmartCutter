import React from "react";
import { Grid3x3, Hand, Scan, SquareDashed } from "lucide-react";
import { ActiveTool, useEditorStore } from "../store/useEditorStore";

interface ToolDefinition {
  id: ActiveTool;
  label: string;
  shortLabel: string;
  shortcut: string;
  icon: React.ReactNode;
}

const TOOLS: ToolDefinition[] = [
  {
    id: "rectangle",
    label: "Seleção Retangular",
    shortLabel: "Retângulo",
    shortcut: "M",
    icon: <SquareDashed size={17} strokeWidth={1.75} />,
  },
  {
    id: "sprite",
    label: "Grade de Sprites",
    shortLabel: "Sprites",
    shortcut: "G",
    icon: <Grid3x3 size={17} strokeWidth={1.75} />,
  },
  {
    id: "trim",
    label: "Menor Área",
    shortLabel: "Menor área",
    shortcut: "T",
    icon: <Scan size={17} strokeWidth={1.75} />,
  },
  {
    id: "hand",
    label: "Mover tela",
    shortLabel: "Mover",
    shortcut: "H ou Espaço",
    icon: <Hand size={17} strokeWidth={1.75} />,
  },
];

export const ToolRail: React.FC = () => {
  const activeTool = useEditorStore((s) => s.activeTool);
  const toolRailWidth = useEditorStore((s) => s.toolRailWidth);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);

  const showLabels = toolRailWidth >= 104;

  return (
    <nav
      className={`tool-rail${showLabels ? " is-expanded" : ""}`}
      style={{ width: `${toolRailWidth}px` }}
      aria-label="Ferramentas"
    >
      {TOOLS.map((tool) => {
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
