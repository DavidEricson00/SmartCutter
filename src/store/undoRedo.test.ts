import { beforeEach, describe, expect, it } from "vitest";
import { ImageInfo, useEditorStore } from "./useEditorStore";

const IMG: ImageInfo = {
  path: "/tmp/canvas.png",
  fileName: "canvas.png",
  stem: "canvas",
  width: 500,
  height: 500,
  format: "PNG",
};

describe("undo/redo for rectangular crop areas", () => {
  beforeEach(() => {
    const s = useEditorStore.getState();
    s.clearImage();
    s.setImage(IMG);
  });

  it("undoes and redoes creating, moving, adding and removing crop areas", () => {
    // 1) Create first area
    useEditorStore.getState().setSelection({ x: 10, y: 10, width: 30, height: 30 }, true);
    expect(useEditorStore.getState().areas).toHaveLength(1);

    // 2) Add second area
    useEditorStore.getState().addCropArea();
    expect(useEditorStore.getState().areas).toHaveLength(2);

    // 3) Delete active area (Delete key behavior)
    useEditorStore.getState().removeActiveCropArea();
    expect(useEditorStore.getState().areas).toHaveLength(1);

    // Undo deletion -> 2 areas again
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().areas).toHaveLength(2);

    // Undo add -> 1 area again
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().areas).toHaveLength(1);

    // Undo initial selection -> empty and not dirty
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().areas).toHaveLength(0);
    expect(useEditorStore.getState().canUndo).toBe(false);
    expect(useEditorStore.getState().canRedo).toBe(true);
    expect(useEditorStore.getState().docStates[IMG.path].dirty).toBe(false);

    // Redo twice -> 2 areas restored
    useEditorStore.getState().redo();
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().areas).toHaveLength(2);
    expect(useEditorStore.getState().docStates[IMG.path].dirty).toBe(true);
  });
});
