import { beforeEach, describe, expect, it } from "vitest";
import { ImageInfo, useEditorStore } from "./useEditorStore";

const IMG_A: ImageInfo = {
  path: "/tmp/a.png",
  fileName: "a.png",
  stem: "a",
  width: 400,
  height: 300,
  format: "PNG",
};

const IMG_B: ImageInfo = {
  path: "/tmp/b.png",
  fileName: "b.png",
  stem: "b",
  width: 200,
  height: 200,
  format: "PNG",
};

describe("per-image state, reorder, and unsaved changes guard", () => {
  beforeEach(() => {
    const s = useEditorStore.getState();
    s.clearImage();
    s.setKeepArea(false);
    s.setViewportSize({ width: 800, height: 600 });
  });

  it("keeps separate selection, rotation, and flip per image when keepArea is off", () => {
    const s = useEditorStore.getState();
    s.addImages([IMG_A, IMG_B]);
    s.setSelection({ x: 10, y: 20, width: 80, height: 60 });
    s.rotateRight();
    s.flipHorizontal();

    useEditorStore.getState().selectImageIndex(1);
    let curr = useEditorStore.getState();
    expect(curr.image?.path).toBe(IMG_B.path);
    expect(curr.selection).toBeNull();
    expect(curr.rotation).toBe(0);
    expect(curr.flipH).toBe(false);

    // Switch back to A: its own state is restored
    useEditorStore.getState().selectImageIndex(0);
    curr = useEditorStore.getState();
    expect(curr.rotation).toBe(90);
    expect(curr.flipH).toBe(true);
    expect(curr.selection).not.toBeNull();
  });

  it("closes clean images directly and prompts confirmation for dirty images", () => {
    const s = useEditorStore.getState();
    s.addImages([IMG_A, IMG_B]);

    // IMG_B has no edits -> closes immediately
    const closedB = useEditorStore.getState().requestCloseImage(1);
    expect(closedB).toBe(true);
    expect(useEditorStore.getState().images).toHaveLength(1);
    expect(useEditorStore.getState().pendingClose).toBeNull();

    // Edit IMG_A -> becomes dirty -> close prompts confirmation
    useEditorStore.getState().setSelection({ x: 5, y: 5, width: 50, height: 50 });
    const closedA = useEditorStore.getState().requestCloseImage(0);
    expect(closedA).toBe(false);
    expect(useEditorStore.getState().pendingClose).toEqual({
      type: "image",
      index: 0,
      fileName: "a.png",
    });

    // App close also prompts when dirty
    const appClosed = useEditorStore.getState().requestCloseApp();
    expect(appClosed).toBe(false);
    expect(useEditorStore.getState().pendingClose).toEqual({
      type: "app",
      dirtyCount: 1,
    });

    // After marking exported, app and image close directly without prompt
    useEditorStore.getState().clearPendingClose();
    useEditorStore.getState().markExported([IMG_A.path]);
    expect(useEditorStore.getState().requestCloseApp()).toBe(true);
    expect(useEditorStore.getState().requestCloseImage(0)).toBe(true);
    expect(useEditorStore.getState().images).toHaveLength(0);
  });

  it("reorders thumbnails while keeping the active image selected", () => {
    const s = useEditorStore.getState();
    s.addImages([IMG_A, IMG_B]);
    s.selectImageIndex(0); // IMG_A active

    useEditorStore.getState().reorderImages(0, 1);
    const curr = useEditorStore.getState();
    expect(curr.images.map((i) => i.fileName)).toEqual(["b.png", "a.png"]);
    expect(curr.activeImageIndex).toBe(1);
    expect(curr.image?.fileName).toBe("a.png");
  });
});
