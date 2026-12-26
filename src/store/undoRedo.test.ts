import { beforeEach, describe, expect, it } from "vitest";
import { makeEllipseArea } from "../tools/selection/selectionModel";
import { ImageInfo, useEditorStore } from "./useEditorStore";

const IMG: ImageInfo = {
  path: "/tmp/canvas.png",
  fileName: "canvas.png",
  stem: "canvas",
  width: 500,
  height: 500,
  format: "PNG",
};

describe("undo/redo for selections and pixel removals", () => {
  beforeEach(() => {
    const s = useEditorStore.getState();
    s.clearImage();
    s.setImage(IMG);
  });

  it("removes three elements and undoes three times back to initial state, then redoes", () => {
    // Draw a selection and erase 3 times
    useEditorStore.getState().setSelection({ x: 10, y: 10, width: 30, height: 30 }, true);
    useEditorStore.getState().eraseActiveSelection();

    useEditorStore.getState().setSelection({ x: 60, y: 60, width: 30, height: 30 }, false);
    useEditorStore.getState().eraseActiveSelection();

    useEditorStore.getState().setSelection({ x: 120, y: 120, width: 30, height: 30 }, false);
    useEditorStore.getState().eraseActiveSelection();

    expect(useEditorStore.getState().pixelEdits).toHaveLength(3);
    expect(useEditorStore.getState().canUndo).toBe(true);

    // Undo 3 times -> all 3 pixel removals are undone
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().pixelEdits).toHaveLength(2);
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().pixelEdits).toHaveLength(1);
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().pixelEdits).toHaveLength(0);

    // One more undo returns to initial empty selection state
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().areas).toHaveLength(0);
    expect(useEditorStore.getState().canUndo).toBe(false);
    expect(useEditorStore.getState().canRedo).toBe(true);

    // Redo restores selection and removals
    useEditorStore.getState().redo();
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().pixelEdits).toHaveLength(1);
  });

  it("supports keepOnly, invert selection, and ellipse areas in saved library", () => {
    const ellipse = makeEllipseArea({ x: 50, y: 50, width: 100, height: 100 });
    useEditorStore.getState().setSelection(ellipse, true);
    useEditorStore.getState().invertActiveSelection();
    expect(useEditorStore.getState().selection?.inverted).toBe(true);

    useEditorStore.getState().keepOnlyActiveSelection();
    expect(useEditorStore.getState().pixelEdits).toHaveLength(1);
    expect(useEditorStore.getState().pixelEdits[0].mode).toBe("keepOnly");

    const saved = useEditorStore.getState().saveCurrentAreaToLibrary("Círculo");
    expect(saved?.areas[0].ops[0].shape.kind).toBe("ellipse");
    expect(saved?.areas[0].inverted).toBe(true);
  });
});
