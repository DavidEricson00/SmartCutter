import { beforeEach, describe, expect, it } from "vitest";
import { scaleRectToSize } from "../tools/rectangle/rectMath";
import { ImageInfo, useEditorStore } from "./useEditorStore";

const IMG_1000: ImageInfo = {
  path: "/tmp/img1000.png",
  fileName: "img1000.png",
  stem: "img1000",
  width: 1000,
  height: 1000,
  format: "PNG",
};

describe("saved areas, scaling, multi-crop areas, and repeat last crop", () => {
  beforeEach(() => {
    const s = useEditorStore.getState();
    s.clearImage();
    s.setKeepArea(false);
    s.setLastCropAction(null);
    for (const area of s.savedAreas) {
      s.deleteSavedArea(area.id);
    }
  });

  it("saves, renames, and deletes areas in the library", () => {
    const s = useEditorStore.getState();
    s.setImage(IMG_1000);
    s.setSelection({ x: 500, y: 800, width: 200, height: 150 });

    const created = useEditorStore.getState().saveCurrentAreaToLibrary("Cabeçalho");
    expect(created).not.toBeNull();
    expect(created?.sourceWidth).toBe(1000);
    expect(created?.sourceHeight).toBe(1000);
    expect(useEditorStore.getState().savedAreas).toHaveLength(1);

    useEditorStore.getState().renameSavedArea(created!.id, "Topo");
    expect(useEditorStore.getState().savedAreas[0].name).toBe("Topo");

    useEditorStore.getState().deleteSavedArea(created!.id);
    expect(useEditorStore.getState().savedAreas).toHaveLength(0);
  });

  it("scales saved area proportionally to different target image size", () => {
    const scaled = scaleRectToSize(
      { x: 500, y: 800, width: 200, height: 100 },
      { width: 1000, height: 1000 },
      { width: 500, height: 500 }
    );
    expect(scaled).toEqual({ x: 250, y: 400, width: 100, height: 50 });
  });

  it("manages multiple numbered crop areas cleanly while keeping single area seamless", () => {
    const s = useEditorStore.getState();
    s.setImage(IMG_1000);
    s.setSelection({ x: 10, y: 20, width: 100, height: 80 });
    expect(useEditorStore.getState().areas).toHaveLength(1);

    // Add second area
    useEditorStore.getState().addCropArea();
    let curr = useEditorStore.getState();
    expect(curr.areas).toHaveLength(2);
    expect(curr.activeAreaIndex).toBe(1);

    // Select area #1 and move it
    useEditorStore.getState().selectCropArea(0);
    useEditorStore.getState().setSelection({ x: 50, y: 60, width: 100, height: 80 });
    curr = useEditorStore.getState();
    expect(curr.areas[0]).toEqual({ x: 50, y: 60, width: 100, height: 80 });
    expect(curr.areas[1]).toEqual({ x: 34, y: 44, width: 100, height: 80 });

    // Remove active area #1 -> area #2 remains
    useEditorStore.getState().removeActiveCropArea();
    curr = useEditorStore.getState();
    expect(curr.areas).toHaveLength(1);
    expect(curr.activeAreaIndex).toBe(0);
    expect(curr.selection).toEqual({ x: 34, y: 44, width: 100, height: 80 });
  });

  it("stores lastCropAction for Ctrl+R repeat", () => {
    useEditorStore.getState().setLastCropAction({
      kind: "rect",
      areas: [{ x: 10, y: 10, width: 50, height: 50 }],
    });
    expect(useEditorStore.getState().lastCropAction).toEqual({
      kind: "rect",
      areas: [{ x: 10, y: 10, width: 50, height: 50 }],
    });
  });
});
