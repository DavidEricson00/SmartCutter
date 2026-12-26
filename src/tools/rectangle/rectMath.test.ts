import { describe, expect, it } from "vitest";
import {
  computeCenteredZoom,
  computeDrawnRect,
  computeFitView,
  flipRectHorizontal,
  flipRectVertical,
  getKonvaFlipGroupProps,
  getOrientedSize,
  isCenterModifierActive,
  moveRect,
  previewSanitizedFilename,
  resizeRectByHandle,
  rotateRect90CCW,
  rotateRect90CW,
  screenToImagePoint,
} from "./rectMath";
import { doesRectFitSize, useEditorStore } from "../../store/useEditorStore";

const BOUNDS = { width: 1000, height: 800 };

describe("rectangle tool math", () => {
  it("draws a perfect square when Shift is held", () => {
    const rect = computeDrawnRect(
      { x: 100, y: 100 },
      { x: 250, y: 180 },
      BOUNDS,
      { shift: true, center: false }
    );
    expect(rect).toEqual({ x: 100, y: 100, width: 150, height: 150 });
  });

  it("draws from center when Alt or Ctrl is held", () => {
    expect(isCenterModifierActive({ altKey: true, ctrlKey: false })).toBe(true);
    expect(isCenterModifierActive({ altKey: false, ctrlKey: true })).toBe(true);
    expect(isCenterModifierActive({ altKey: false, ctrlKey: false })).toBe(false);

    const rect = computeDrawnRect(
      { x: 300, y: 300 },
      { x: 350, y: 380 },
      BOUNDS,
      { shift: false, center: true }
    );
    expect(rect).toEqual({ x: 250, y: 220, width: 100, height: 160 });
  });

  it("draws a square from center when Shift + Alt/Ctrl are held", () => {
    const rect = computeDrawnRect(
      { x: 300, y: 300 },
      { x: 360, y: 320 },
      BOUNDS,
      { shift: true, center: true }
    );
    expect(rect).toEqual({ x: 240, y: 240, width: 120, height: 120 });
  });

  it("moves rect inside bounds without changing size", () => {
    const start = { x: 100, y: 100, width: 200, height: 150 };
    expect(moveRect(start, 25, -30, BOUNDS)).toEqual({
      x: 125,
      y: 70,
      width: 200,
      height: 150,
    });
    expect(moveRect(start, 9999, 9999, BOUNDS)).toEqual({
      x: 800,
      y: 650,
      width: 200,
      height: 150,
    });
  });

  it("preserves aspect ratio on corner handle resize with Shift", () => {
    const start = { x: 100, y: 100, width: 200, height: 100 };
    const resized = resizeRectByHandle(
      start,
      "se",
      { x: 400, y: 220 },
      BOUNDS,
      { shift: true, center: false }
    );
    expect(resized.x).toBe(100);
    expect(resized.y).toBe(100);
    expect(resized.width / resized.height).toBeCloseTo(2, 2);
    expect(resized.width).toBe(300);
    expect(resized.height).toBe(150);
  });

  it("resizes symmetrically from center on handle resize with Alt/Ctrl", () => {
    const start = { x: 200, y: 200, width: 100, height: 100 };
    const resized = resizeRectByHandle(
      start,
      "se",
      { x: 350, y: 320 },
      BOUNDS,
      { shift: false, center: true }
    );
    expect(resized.x + resized.width / 2).toBe(250);
    expect(resized.y + resized.height / 2).toBe(250);
    expect(resized.width).toBe(200);
    expect(resized.height).toBe(140);
  });

  it("preserves aspect ratio AND center with Shift + Alt/Ctrl", () => {
    const start = { x: 200, y: 200, width: 100, height: 50 };
    const resized = resizeRectByHandle(
      start,
      "nw",
      { x: 150, y: 180 },
      BOUNDS,
      { shift: true, center: true }
    );
    expect(resized.x + resized.width / 2).toBeCloseTo(250, 0);
    expect(resized.y + resized.height / 2).toBeCloseTo(225, 0);
    expect(resized.width / resized.height).toBeCloseTo(2, 2);
  });

  it("works identically under zoom and 90° rotation", () => {
    const origW = 800;
    const origH = 400;
    const oriented = getOrientedSize(origW, origH, 90);
    expect(oriented).toEqual({ width: 400, height: 800 });

    const imgPt = screenToImagePoint({ x: 550, y: 580 }, { x: 50, y: 80 }, 2.5);
    expect(imgPt).toEqual({ x: 200, y: 200 });

    const start = { x: 50, y: 50, width: 100, height: 100 };
    const resized = resizeRectByHandle(
      start,
      "se",
      imgPt,
      oriented,
      { shift: true, center: false }
    );
    expect(resized).toEqual({ x: 50, y: 50, width: 150, height: 150 });
  });

  it("rotates and flips selection rectangle cleanly", () => {
    const rect = { x: 10, y: 20, width: 30, height: 40 };
    const cw = rotateRect90CW(rect, 200, 100);
    expect(rotateRect90CCW(cw, 100, 200)).toEqual(rect);

    const flippedH = flipRectHorizontal(rect, 200);
    expect(flippedH).toEqual({ x: 160, y: 20, width: 30, height: 40 });
    expect(flipRectHorizontal(flippedH, 200)).toEqual(rect);

    const flippedV = flipRectVertical(rect, 100);
    expect(flippedV).toEqual({ x: 10, y: 40, width: 30, height: 40 });
    expect(flipRectVertical(flippedV, 100)).toEqual(rect);

    expect(getKonvaFlipGroupProps(200, 100, true, false)).toEqual({
      x: 200,
      y: 0,
      scaleX: -1,
      scaleY: 1,
    });
  });

  it("keeps flipH/flipV and selection aligned when combined with 90° rotation in store", () => {
    const store = useEditorStore.getState();
    store.setViewportSize({ width: 800, height: 600 });
    store.setImage({
      path: "/tmp/test.png",
      fileName: "test.png",
      stem: "test",
      width: 100,
      height: 60,
      format: "PNG",
    });
    store.setSelection({ x: 10, y: 5, width: 20, height: 10 });

    // Flip H on 100x60 -> x becomes 100 - 30 = 70
    useEditorStore.getState().flipHorizontal();
    let s = useEditorStore.getState();
    expect(s.flipH).toBe(true);
    expect(s.flipV).toBe(false);
    expect(s.selection).toMatchObject({ x: 70, y: 5, width: 20, height: 10 });

    // Rotate +90° CW -> flipH/flipV swap (flipH=false, flipV=true), selection rotates on 100x60
    useEditorStore.getState().rotateRight();
    s = useEditorStore.getState();
    expect(s.rotation).toBe(90);
    expect(s.flipH).toBe(false);
    expect(s.flipV).toBe(true);
    expect(s.selection).toMatchObject({ x: 45, y: 70, width: 10, height: 20 });

    // Flip V on 60x100 -> flipV toggles back to false, selection mirrors vertically on height=100
    useEditorStore.getState().flipVertical();
    s = useEditorStore.getState();
    expect(s.flipH).toBe(false);
    expect(s.flipV).toBe(false);
    expect(s.selection).toMatchObject({ x: 45, y: 10, width: 10, height: 20 });
  });

  it("updates zoom correctly for fit, +/-, and 100% including small images", () => {
    // Small 64x64 sprite in 800x600 viewport should scale ABOVE 100% on Fit
    const fit = computeFitView({ width: 64, height: 64 }, { width: 800, height: 600 }, 40);
    expect(fit.zoom).toBeGreaterThan(1);

    const zoomed = computeCenteredZoom(1, { x: 100, y: 100 }, 2, {
      width: 800,
      height: 600,
    });
    expect(zoomed.zoom).toBe(2);

    const store = useEditorStore.getState();
    store.setViewportSize({ width: 800, height: 600 });
    store.setImage({
      path: "/tmp/big.png",
      fileName: "big.png",
      stem: "big",
      width: 2000,
      height: 1000,
      format: "PNG",
    });
    useEditorStore.getState().fitToScreen();
    const fitZoom = useEditorStore.getState().zoom;
    expect(fitZoom).toBeLessThan(1);

    useEditorStore.getState().zoomIn();
    expect(useEditorStore.getState().zoom).toBeGreaterThan(fitZoom);

    useEditorStore.getState().zoomTo100();
    expect(useEditorStore.getState().zoom).toBe(1);

    useEditorStore.getState().zoomOut();
    expect(useEditorStore.getState().zoom).toBeLessThan(1);
  });

  it("preserves selection across images when keepArea is enabled and detects out-of-bounds", () => {
    const store = useEditorStore.getState();
    store.clearImage();
    store.setViewportSize({ width: 800, height: 600 });
    store.setKeepArea(true);
    store.addImages([
      {
        path: "/tmp/img1.png",
        fileName: "img1.png",
        stem: "img1",
        width: 500,
        height: 500,
        format: "PNG",
      },
      {
        path: "/tmp/img2.png",
        fileName: "img2.png",
        stem: "img2",
        width: 100,
        height: 100,
        format: "PNG",
      },
    ]);
    store.setSelection({ x: 50, y: 50, width: 200, height: 200 });

    useEditorStore.getState().selectImageIndex(1);
    const s = useEditorStore.getState();
    expect(s.image?.fileName).toBe("img2.png");
    expect(s.selection).toMatchObject({ x: 50, y: 50, width: 200, height: 200 });
    expect(doesRectFitSize(s.selection!, { width: 100, height: 100 })).toBe(false);
    expect(doesRectFitSize(s.selection!, { width: 500, height: 500 })).toBe(true);

    // Resetting sprite restores defaults
    useEditorStore.getState().updateSprite({ cellWidth: 64, margin: 8 });
    useEditorStore.getState().resetSprite();
    expect(useEditorStore.getState().sprite.cellWidth).toBe(16);
    expect(useEditorStore.getState().sprite.margin).toBe(0);
  });

  it("sanitizes filenames identically to Rust naming rules", () => {
    expect(previewSanitizedFilename("Foto Café (Férias) 2026!")).toBe(
      "Foto_Cafe_Ferias_2026"
    );
    expect(previewSanitizedFilename("ação coração: teste/1*2?")).toBe(
      "acao_coracao_teste12"
    );
    expect(previewSanitizedFilename("!!!")).toBe("corte");
  });
});
