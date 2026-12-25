import { describe, expect, it } from "vitest";
import {
  computeDrawnRect,
  getOrientedSize,
  moveRect,
  previewSanitizedFilename,
  resizeRectByHandle,
  rotateRect90CCW,
  rotateRect90CW,
  screenToImagePoint,
} from "./rectMath";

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

  it("draws from center when Alt/center is held", () => {
    const rect = computeDrawnRect(
      { x: 300, y: 300 },
      { x: 350, y: 380 },
      BOUNDS,
      { shift: false, center: true }
    );
    expect(rect).toEqual({ x: 250, y: 220, width: 100, height: 160 });
  });

  it("draws a square from center when Shift + Alt are held", () => {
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
    // Clamps at right/bottom edge
    expect(moveRect(start, 9999, 9999, BOUNDS)).toEqual({
      x: 800,
      y: 650,
      width: 200,
      height: 150,
    });
  });

  it("preserves aspect ratio on corner handle resize with Shift", () => {
    const start = { x: 100, y: 100, width: 200, height: 100 }; // 2:1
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

  it("resizes symmetrically from center on handle resize with Alt", () => {
    const start = { x: 200, y: 200, width: 100, height: 100 }; // center (250, 250)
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

  it("preserves aspect ratio AND center with Shift + Alt", () => {
    const start = { x: 200, y: 200, width: 100, height: 50 }; // center (250, 225), 2:1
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

    // Screen pointer under 2.5x zoom with pan offset (50, 80)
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

  it("rotates selection rectangle 90° CW and CCW cleanly", () => {
    const rect = { x: 10, y: 20, width: 30, height: 40 };
    const cw = rotateRect90CW(rect, 200, 100);
    // Round-trip CCW on rotated dimensions (100 x 200)
    const back = rotateRect90CCW(cw, 100, 200);
    expect(back).toEqual(rect);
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
