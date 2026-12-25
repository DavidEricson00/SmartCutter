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

const IMG_C: ImageInfo = {
  path: "/tmp/c.png",
  fileName: "c.png",
  stem: "c",
  width: 300,
  height: 300,
  format: "PNG",
};

describe("per-image state, reorder, and unsaved close queue", () => {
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

    useEditorStore.getState().selectImageIndex(0);
    curr = useEditorStore.getState();
    expect(curr.rotation).toBe(90);
    expect(curr.flipH).toBe(true);
    expect(curr.selection).not.toBeNull();
  });

  it("closes clean images directly and queues dirty single image", () => {
    const s = useEditorStore.getState();
    s.addImages([IMG_A, IMG_B]);

    expect(useEditorStore.getState().requestCloseImage(1)).toBe(true);
    expect(useEditorStore.getState().images).toHaveLength(1);
    expect(useEditorStore.getState().closeQueue).toBeNull();

    useEditorStore.getState().setSelection({ x: 5, y: 5, width: 50, height: 50 });
    expect(useEditorStore.getState().requestCloseImage(0)).toBe(false);
    expect(useEditorStore.getState().closeQueue).toEqual({
      mode: "image",
      queue: [IMG_A.path],
      total: 1,
      processed: 0,
      awaitingExport: false,
    });

    // Discarding single image closes it and finishes with "done" (not "close-app")
    expect(useEditorStore.getState().discardCurrentInCloseQueue()).toBe("done");
    expect(useEditorStore.getState().images).toHaveLength(0);
    expect(useEditorStore.getState().closeQueue).toBeNull();
  });

  it("walks app close queue one image at a time, preserves on export cancel, and closes app at end", () => {
    const s = useEditorStore.getState();
    s.addImages([IMG_A, IMG_B, IMG_C]);

    // Make all 3 dirty
    useEditorStore.getState().selectImageIndex(0);
    useEditorStore.getState().setSelection({ x: 1, y: 1, width: 20, height: 20 });
    useEditorStore.getState().selectImageIndex(1);
    useEditorStore.getState().rotateRight();
    useEditorStore.getState().selectImageIndex(2);
    useEditorStore.getState().flipHorizontal();

    // Start app close -> focuses IMG_A (1 of 3)
    expect(useEditorStore.getState().requestCloseApp()).toBe(false);
    let curr = useEditorStore.getState();
    expect(curr.image?.path).toBe(IMG_A.path);
    expect(curr.closeQueue).toEqual({
      mode: "app",
      queue: [IMG_A.path, IMG_B.path, IMG_C.path],
      total: 3,
      processed: 0,
      awaitingExport: false,
    });

    // Begin export for IMG_A, then cancel ExportModal -> IMG_A must stay open!
    useEditorStore.getState().beginExportForCloseQueue();
    expect(useEditorStore.getState().closeQueue?.awaitingExport).toBe(true);
    useEditorStore.getState().closeExportModal();
    curr = useEditorStore.getState();
    expect(curr.images).toHaveLength(3);
    expect(curr.closeQueue?.awaitingExport).toBe(false);
    expect(curr.closeQueue?.queue[0]).toBe(IMG_A.path);

    // Complete export for IMG_A -> advances to IMG_B (2 of 3)
    useEditorStore.getState().beginExportForCloseQueue();
    expect(useEditorStore.getState().completeExportForCloseQueue()).toBe("continue");
    curr = useEditorStore.getState();
    expect(curr.image?.path).toBe(IMG_B.path);
    expect(curr.closeQueue?.processed).toBe(1);
    expect(curr.closeQueue?.queue).toEqual([IMG_B.path, IMG_C.path]);

    // Discard IMG_B -> advances to IMG_C (3 of 3)
    expect(useEditorStore.getState().discardCurrentInCloseQueue()).toBe("continue");
    curr = useEditorStore.getState();
    expect(curr.image?.path).toBe(IMG_C.path);
    expect(curr.closeQueue?.processed).toBe(2);

    // Discard IMG_C -> queue finished -> signals "close-app"
    expect(useEditorStore.getState().discardCurrentInCloseQueue()).toBe("close-app");
    expect(useEditorStore.getState().closeQueue).toBeNull();
  });

  it("cancels app close keeping remaining images, and supports discard all", () => {
    const s = useEditorStore.getState();
    s.addImages([IMG_A, IMG_B]);
    useEditorStore.getState().selectImageIndex(0);
    useEditorStore.getState().rotateRight();
    useEditorStore.getState().selectImageIndex(1);
    useEditorStore.getState().flipVertical();

    useEditorStore.getState().requestCloseApp();
    // Discard IMG_A, then Cancel on IMG_B -> IMG_B remains open
    expect(useEditorStore.getState().discardCurrentInCloseQueue()).toBe("continue");
    useEditorStore.getState().cancelCloseQueue();
    expect(useEditorStore.getState().closeQueue).toBeNull();
    expect(useEditorStore.getState().images.map((i) => i.path)).toEqual([IMG_B.path]);

    // Start app close again and click Discard All -> signals "close-app"
    expect(useEditorStore.getState().requestCloseApp()).toBe(false);
    expect(useEditorStore.getState().discardAllInCloseQueue()).toBe("close-app");
    expect(useEditorStore.getState().closeQueue).toBeNull();
  });

  it("reorders thumbnails while keeping the active image selected", () => {
    const s = useEditorStore.getState();
    s.addImages([IMG_A, IMG_B]);
    s.selectImageIndex(0);

    useEditorStore.getState().reorderImages(0, 1);
    const curr = useEditorStore.getState();
    expect(curr.images.map((i) => i.fileName)).toEqual(["b.png", "a.png"]);
    expect(curr.activeImageIndex).toBe(1);
    expect(curr.image?.fileName).toBe("a.png");
  });
});
