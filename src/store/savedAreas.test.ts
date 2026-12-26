import { beforeEach, describe, expect, it } from "vitest";
import { scaleRectToSize } from "../tools/rectangle/rectMath";
import { makeRectArea } from "../tools/selection/selectionModel";
import {
  ImageInfo,
  parseSavedAreasJson,
  useEditorStore,
} from "./useEditorStore";

const IMG_1000: ImageInfo = {
  path: "/tmp/img1000.png",
  fileName: "img1000.png",
  stem: "img1000",
  width: 1000,
  height: 1000,
  format: "PNG",
};

describe("saved areas, multi-area sets, scaling, and repeat last crop", () => {
  beforeEach(() => {
    const s = useEditorStore.getState();
    s.clearImage();
    s.setKeepArea(false);
    s.setLastCropAction(null);
    for (const area of s.savedAreas) {
      s.deleteSavedArea(area.id);
    }
  });

  it("saves multiple selections as a single ordered item, renames, and deletes only when confirmed", () => {
    const s = useEditorStore.getState();
    s.setImage(IMG_1000);
    s.setAreas(
      [
        { x: 100, y: 200, width: 120, height: 80 },
        { x: 500, y: 800, width: 200, height: 150 },
      ],
      0
    );

    const created = useEditorStore.getState().saveCurrentAreaToLibrary("Kit Sprites");
    expect(created).not.toBeNull();
    expect(created?.areas[0]).toMatchObject({ x: 100, y: 200, width: 120, height: 80 });
    expect(created?.areas[1]).toMatchObject({ x: 500, y: 800, width: 200, height: 150 });
    expect(created?.sourceWidth).toBe(1000);
    expect(created?.sourceHeight).toBe(1000);
    expect(useEditorStore.getState().savedAreas).toHaveLength(1);

    // Rename works and ignores blank names
    useEditorStore.getState().renameSavedArea(created!.id, "Kit Principal");
    expect(useEditorStore.getState().savedAreas[0].name).toBe("Kit Principal");
    useEditorStore.getState().renameSavedArea(created!.id, "   ");
    expect(useEditorStore.getState().savedAreas[0].name).toBe("Kit Principal");

    // Delete removes the item
    useEditorStore.getState().deleteSavedArea(created!.id);
    expect(useEditorStore.getState().savedAreas).toHaveLength(0);
  });

  it("migrates legacy single-area storage items alongside new multi-area items", () => {
    const raw = JSON.stringify([
      {
        id: "old-1",
        name: "Antiga",
        x: 10,
        y: 20,
        width: 30,
        height: 40,
        sourceWidth: 500,
        sourceHeight: 500,
      },
      {
        id: "new-2",
        name: "Nova",
        areas: [
          { x: 0, y: 0, width: 50, height: 50 },
          { x: 50, y: 50, width: 50, height: 50 },
        ],
        sourceWidth: 200,
        sourceHeight: 200,
      },
    ]);

    const parsed = parseSavedAreasJson(raw);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].areas[0]).toMatchObject({ x: 10, y: 20, width: 30, height: 40 });
    expect(parsed[1].areas).toHaveLength(2);
  });

  it("scales every area in a saved set proportionally to a different target image size", () => {
    const sourceAreas = [
      { x: 100, y: 200, width: 200, height: 100 },
      { x: 500, y: 800, width: 200, height: 100 },
    ];
    const scaled = sourceAreas.map((r) =>
      scaleRectToSize(r, { width: 1000, height: 1000 }, { width: 500, height: 500 })
    );
    expect(scaled).toEqual([
      { x: 50, y: 100, width: 100, height: 50 },
      { x: 250, y: 400, width: 100, height: 50 },
    ]);
  });

  it("manages multiple numbered crop areas cleanly while keeping single area seamless", () => {
    const s = useEditorStore.getState();
    s.setImage(IMG_1000);
    s.setSelection({ x: 10, y: 20, width: 100, height: 80 });
    expect(useEditorStore.getState().areas).toHaveLength(1);

    useEditorStore.getState().addCropArea();
    let curr = useEditorStore.getState();
    expect(curr.areas).toHaveLength(2);
    expect(curr.activeAreaIndex).toBe(1);

    useEditorStore.getState().selectCropArea(0);
    useEditorStore.getState().setSelection({ x: 50, y: 60, width: 100, height: 80 });
    curr = useEditorStore.getState();
    expect(curr.areas[0]).toMatchObject({ x: 50, y: 60, width: 100, height: 80 });
    expect(curr.areas[1]).toMatchObject({ x: 34, y: 44, width: 100, height: 80 });

    useEditorStore.getState().removeActiveCropArea();
    curr = useEditorStore.getState();
    expect(curr.areas).toHaveLength(1);
    expect(curr.activeAreaIndex).toBe(0);
    expect(curr.selection).toMatchObject({ x: 34, y: 44, width: 100, height: 80 });
  });

  it("stores lastCropAction for Ctrl+R repeat", () => {
    useEditorStore.getState().setLastCropAction({
      kind: "rect",
      areas: [makeRectArea({ x: 10, y: 10, width: 50, height: 50 })],
    });
    expect(useEditorStore.getState().lastCropAction).toEqual({
      kind: "rect",
      areas: [makeRectArea({ x: 10, y: 10, width: 50, height: 50 })],
    });
  });
});
