import { describe, it, expect, beforeEach } from "vitest";
import {
  useEditorStore,
  isAnyModalOpen,
  parseSavedAreasWithReport,
  type ImageInfo,
} from "./useEditorStore";

function makeImg(path: string, width = 100, height = 80): ImageInfo {
  const fileName = path.split("/").pop() ?? path;
  const stem = fileName.replace(/\.[^.]+$/, "");
  return {
    path,
    fileName,
    stem,
    width,
    height,
    format: "PNG",
  };
}

describe("Regressões de escopo limpo e auditoria", () => {
  beforeEach(() => {
    const s = useEditorStore.getState();
    s.clearImage();
    useEditorStore.setState({
      activeTool: "rectangle",
      exportModalOpen: false,
      savedAreasModalOpen: false,
      sizeMismatchPrompt: null,
      closeQueue: null,
    });
  });

  it("Áreas salvas com formas removidas (elipse, laço, varinha, invertida) são ignoradas sem quebrar e reportam contagem", () => {
    const raw = JSON.stringify([
      {
        id: "1",
        name: "Misto",
        sourceWidth: 500,
        sourceHeight: 500,
        areas: [
          { x: 10, y: 20, width: 30, height: 40 },
          {
            x: 50,
            y: 50,
            width: 60,
            height: 60,
            ops: [{ op: "replace", shape: { kind: "ellipse", x: 50, y: 50, width: 60, height: 60 } }],
          },
          {
            x: 5,
            y: 5,
            width: 20,
            height: 20,
            ops: [{ op: "replace", shape: { kind: "wand", seedX: 5, seedY: 5, tolerance: 24, contiguous: true } }],
          },
          {
            x: 0,
            y: 0,
            width: 40,
            height: 40,
            inverted: true,
          },
        ],
      },
      {
        id: "2",
        name: "Só Laço",
        sourceWidth: 500,
        sourceHeight: 500,
        areas: [
          {
            x: 0,
            y: 0,
            width: 50,
            height: 50,
            ops: [{ op: "replace", shape: { kind: "polygon", points: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 25, y: 50 }] } }],
          },
        ],
      },
      {
        id: "3",
        name: "Legado Retangular",
        x: 1,
        y: 2,
        width: 10,
        height: 12,
        sourceWidth: 200,
        sourceHeight: 200,
      },
    ]);

    const report = parseSavedAreasWithReport(raw);
    expect(report.ignoredCount).toBe(4);
    expect(report.areas).toHaveLength(2);
    expect(report.areas[0].name).toBe("Misto");
    expect(report.areas[0].areas).toEqual([{ x: 10, y: 20, width: 30, height: 40 }]);
    expect(report.areas[1].name).toBe("Legado Retangular");
    expect(report.areas[1].areas).toEqual([{ x: 1, y: 2, width: 10, height: 12 }]);
  });

  it("Delete (removeActiveCropArea) exclui apenas a área numerada ativa e preserva as demais", () => {
    useEditorStore.getState().setImage(makeImg("/tmp/a.png"));
    useEditorStore.getState().setAreas(
      [
        { x: 0, y: 0, width: 20, height: 20 },
        { x: 30, y: 10, width: 25, height: 25 },
        { x: 60, y: 20, width: 15, height: 15 },
      ],
      1,
      true
    );

    useEditorStore.getState().removeActiveCropArea();
    const state = useEditorStore.getState();
    expect(state.areas).toEqual([
      { x: 0, y: 0, width: 20, height: 20 },
      { x: 60, y: 20, width: 15, height: 15 },
    ]);
    expect(state.activeAreaIndex).toBe(1);
    expect(state.selection).toEqual({ x: 60, y: 20, width: 15, height: 15 });
  });

  it("isAnyModalOpen bloqueia atalhos globais quando qualquer modal está aberto", () => {
    expect(isAnyModalOpen(useEditorStore.getState())).toBe(false);

    useEditorStore.setState({ exportModalOpen: true });
    expect(isAnyModalOpen(useEditorStore.getState())).toBe(true);
    useEditorStore.setState({ exportModalOpen: false });

    useEditorStore.setState({ savedAreasModalOpen: true });
    expect(isAnyModalOpen(useEditorStore.getState())).toBe(true);
    useEditorStore.setState({ savedAreasModalOpen: false });

    useEditorStore.setState({
      closeQueue: {
        mode: "image",
        queue: ["/tmp/a.png"],
        total: 1,
        processed: 0,
        awaitingExport: false,
      },
    });
    expect(isAnyModalOpen(useEditorStore.getState())).toBe(true);
    useEditorStore.setState({ closeQueue: null });

    expect(isAnyModalOpen(useEditorStore.getState())).toBe(false);
  });
});
