import React from "react";
import { Hand, SquareDashed } from "lucide-react";
import { ActiveTool, useEditorStore } from "../store/useEditorStore";

interface ToolDefinition {
  id: ActiveTool;
  label: string;
  shortcut: string;
  tooltip: string;
  icon: React.ReactNode;
}

const TOOLS: ToolDefinition[] = [
  {
    id: "rectangle",
    label: "Seleção Retangular",
    shortcut: "M",
    tooltip:
      "Seleção Retangular (M) — Shift: proporção/quadrado, Alt ou Ctrl: centro, Espaço ao desenhar: reposicionar, Setas: mover 1/10 px",
    icon: <SquareDashed size={17} strokeWidth={1.75} />,
  },
  {
    id: "hand",
    label: "Mover tela",
    shortcut: "H",
    tooltip: "Mover tela (H ou segure Espaço)",
    icon: <Hand size={17} strokeWidth={1.75} />,
  },
];

export const ToolRail: React.FC = () => {
  const activeTool = useEditorStore((s) => s.activeTool);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);

  return (
    <nav className="tool-rail" aria-label="Ferramentas">
      {TOOLS.map((tool) => {
        const isActive = activeTool === tool.id;
        return (
          <button
            key={tool.id}
            type="button"
            className={`tool-btn${isActive ? " is-active" : ""}`}
            onClick={() => setActiveTool(tool.id)}
            title={tool.tooltip}
            aria-label={`${tool.label} (${tool.shortcut})`}
            aria-pressed={isActive}
          >
            {tool.icon}
          </button>
        );
      })}
    </nav>
  );
};
