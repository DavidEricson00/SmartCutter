import { describe, it, expect, beforeEach } from "vitest";
import {
  useEditorStore,
  isAnyModalOpen,
  type ImageInfo,
} from "./useEditorStore";
import {
  makeRectArea,
  combineSelectionArea,
  type SelectionArea,
} from "../tools/selection/selectionModel";
import type { Rect } from "../tools/rectangle/rectMath";

function makeWandArea(
  rect: Rect,
  seedX: number,
  seedY: number,
  tolerance: number,
  contiguous: boolean
): SelectionArea {
  return {
    ...rect,
    ops: [
      {
        op: "replace",
        shape: { kind: "wand", seedX, seedY, tolerance, contiguous },
      },
    ],
    inverted: false,
    expand: 0,
    feather: 0,
  };
}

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

describe("Regressões Parte 1 (Varinha & Seleção) e Parte 2 (Auditoria)", () => {
  beforeEach(() => {
    const s = useEditorStore.getState();
    s.clearImage();
    useEditorStore.setState({
      activeTool: "wand",
      selectionMode: "replace",
      wand: { tolerance: 24, contiguous: true },
      exportModalOpen: false,
      savedAreasModalOpen: false,
      selectionModifyModal: null,
      sizeMismatchPrompt: null,
      closeQueue: null,
    });
  });

  it("Bug 2: adicionar nova área (+ Área) preserva a seleção da varinha anterior", () => {
    const s = useEditorStore.getState();
    s.setImage(makeImg("/tmp/a.png"));

    const wand1 = makeWandArea({ x: 5, y: 5, width: 20, height: 20 }, 10, 12, 24, true);
    useEditorStore.getState().setSelection(wand1, true);
    expect(useEditorStore.getState().areas).toHaveLength(1);
    expect(useEditorStore.getState().areas[0].ops[0].shape.kind).toBe("wand");

    // Cria nova área para outro recorte
    useEditorStore.getState().addCropArea();
    expect(useEditorStore.getState().areas).toHaveLength(2);
    expect(useEditorStore.getState().activeAreaIndex).toBe(1);

    // Substitui apenas a nova área ativa por outra seleção de varinha
    const wand2 = makeWandArea({ x: 50, y: 40, width: 25, height: 25 }, 60, 50, 15, false);
    useEditorStore.getState().setSelection(wand2, true);

    const after = useEditorStore.getState();
    expect(after.areas).toHaveLength(2);
    expect(after.areas[0].ops[0].shape).toMatchObject({
      kind: "wand",
      seedX: 10,
      seedY: 12,
    });
    expect(after.areas[1].ops[0].shape).toMatchObject({
      kind: "wand",
      seedX: 60,
      seedY: 50,
    });
  });

  it("Bug 3: alterar tolerância e contígua atualiza a última seleção de varinha ao vivo", () => {
    useEditorStore.getState().setImage(makeImg("/tmp/a.png"));

    const wand1 = makeWandArea({ x: 10, y: 10, width: 30, height: 30 }, 15, 20, 24, true);
    useEditorStore.getState().setSelection(wand1, true);

    useEditorStore.getState().updateWand({ tolerance: 60 });
    let lastOp = useEditorStore.getState().selection!.ops[0];
    expect(lastOp.shape).toMatchObject({
      kind: "wand",
      tolerance: 60,
      contiguous: true,
    });

    useEditorStore.getState().updateWand({ contiguous: false });
    lastOp = useEditorStore.getState().selection!.ops[0];
    expect(lastOp.shape).toMatchObject({
      kind: "wand",
      tolerance: 60,
      contiguous: false,
    });
  });

  it("Bug 4: modos Nova, Somar e Subtrair funcionam no store e acumulam ops na varinha", () => {
    useEditorStore.getState().setImage(makeImg("/tmp/a.png"));

    useEditorStore.getState().setSelectionMode("add");
    expect(useEditorStore.getState().selectionMode).toBe("add");

    const base = makeWandArea({ x: 0, y: 0, width: 20, height: 20 }, 5, 5, 20, true);
    const added = combineSelectionArea(
      base,
      "add",
      { kind: "wand", seedX: 40, seedY: 40, tolerance: 20, contiguous: true },
      { x: 35, y: 35, width: 15, height: 15 },
      { width: 100, height: 80 }
    );
    const subtracted = combineSelectionArea(
      added,
      "subtract",
      { kind: "rect", x: 10, y: 10, width: 5, height: 5 },
      { x: 10, y: 10, width: 5, height: 5 },
      { width: 100, height: 80 }
    );
    useEditorStore.getState().setSelection(subtracted, true);

    const ops = useEditorStore.getState().selection!.ops;
    expect(ops).toHaveLength(3);
    expect(ops[0].op).toBe("replace");
    expect(ops[1].op).toBe("add");
    expect(ops[2].op).toBe("subtract");
  });

  it("Bug 5: inverter seleção duas vezes volta ao estado original", () => {
    useEditorStore.getState().setImage(makeImg("/tmp/a.png"));
    useEditorStore.getState().setSelection(makeRectArea({ x: 10, y: 10, width: 30, height: 30 }), true);

    expect(useEditorStore.getState().selection?.inverted).toBe(false);
    useEditorStore.getState().invertActiveSelection();
    expect(useEditorStore.getState().selection?.inverted).toBe(true);
    useEditorStore.getState().invertActiveSelection();
    expect(useEditorStore.getState().selection?.inverted).toBe(false);
  });

  it("Expandir e contrair seleção ajustam expand e suportam Ctrl+Z / Ctrl+Y", () => {
    useEditorStore.getState().setImage(makeImg("/tmp/a.png"));
    useEditorStore.getState().setSelection(makeRectArea({ x: 10, y: 10, width: 30, height: 30 }), true);

    useEditorStore.getState().adjustActiveSelectionExpand(5);
    expect(useEditorStore.getState().selection?.expand).toBe(5);

    useEditorStore.getState().adjustActiveSelectionExpand(-8);
    expect(useEditorStore.getState().selection?.expand).toBe(-3);

    useEditorStore.getState().undo();
    expect(useEditorStore.getState().selection?.expand).toBe(5);

    useEditorStore.getState().redo();
    expect(useEditorStore.getState().selection?.expand).toBe(-3);
  });

  it("Auditoria: desfazer tudo até o estado inicial limpa flag dirty", () => {
    const img = makeImg("/tmp/a.png");
    useEditorStore.getState().setImage(img);
    expect(useEditorStore.getState().docStates[img.path].dirty).toBe(false);

    useEditorStore.getState().setSelection(makeRectArea({ x: 5, y: 5, width: 20, height: 20 }), true);
    useEditorStore.getState().eraseActiveSelection();
    expect(useEditorStore.getState().docStates[img.path].dirty).toBe(true);

    // Desfaz o erase e a criação da seleção
    useEditorStore.getState().undo();
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().docStates[img.path].historyIndex).toBe(0);
    expect(useEditorStore.getState().docStates[img.path].dirty).toBe(false);
  });

  it("Auditoria: isAnyModalOpen bloqueia atalhos globais quando qualquer modal está aberto", () => {
    expect(isAnyModalOpen(useEditorStore.getState())).toBe(false);

    useEditorStore.setState({ exportModalOpen: true });
    expect(isAnyModalOpen(useEditorStore.getState())).toBe(true);
    useEditorStore.setState({ exportModalOpen: false });

    useEditorStore.setState({ savedAreasModalOpen: true });
    expect(isAnyModalOpen(useEditorStore.getState())).toBe(true);
    useEditorStore.setState({ savedAreasModalOpen: false });

    useEditorStore.setState({ selectionModifyModal: "expand" });
    expect(isAnyModalOpen(useEditorStore.getState())).toBe(true);
    useEditorStore.setState({ selectionModifyModal: null });

    expect(isAnyModalOpen(useEditorStore.getState())).toBe(false);
  });
});
