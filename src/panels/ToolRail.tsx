import React from "react";
import {
  CircleDashed,
  Grid3x3,
  Hand,
  Lasso,
  Scan,
  SquareDashed,
  Wand2,
} from "lucide-react";
import { ActiveTool, useEditorStore } from "../store/useEditorStore";

interface ToolDefinition {
  id: ActiveTool;
  label: string;
  shortcut: string;
  icon: React.ReactNode;
}

const TOOLS: ToolDefinition[] = [
  {
    id: "rectangle",
    label: "Seleção Retangular",
    shortcut: "M",
    icon: <SquareDashed size={17} strokeWidth={1.75} />,
  },
  {
    id: "ellipse",
    label: "Seleção Elíptica",
    shortcut: "E",
    icon: <CircleDashed size={17} strokeWidth={1.75} />,
  },
  {
    id: "lasso",
    label: "Laço",
    shortcut: "L",
    icon: <Lasso size={17} strokeWidth={1.75} />,
  },
  {
    id: "wand",
    label: "Varinha Mágica",
    shortcut: "W",
    icon: <Wand2 size={17} strokeWidth={1.75} />,
  },
  {
    id: "sprite",
    label: "Grade de Sprites",
    shortcut: "G",
    icon: <Grid3x3 size={17} strokeWidth={1.75} />,
  },
  {
    id: "trim",
    label: "Menor Área",
    shortcut: "T",
    icon: <Scan size={17} strokeWidth={1.75} />,
  },
  {
    id: "hand",
    label: "Mover tela",
    shortcut: "H",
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
            {tool.icon}
          </button>
        );
      })}
    </nav>
  );
};
