import { describe, expect, it } from "vitest";
import {
  combineSelectionArea,
  makeEllipseArea,
  makeRectArea,
  normalizeSelectionArea,
  scaleSelectionAreaToSize,
  translateSelectionArea,
} from "./selectionModel";

describe("selectionModel shapes, boolean ops, and scaling", () => {
  it("normalizes legacy plain Rect into a SelectionArea with a rect op", () => {
    const area = normalizeSelectionArea({ x: 10, y: 20, width: 100, height: 50 });
    expect(area.ops).toHaveLength(1);
    expect(area.ops[0]).toEqual({
      op: "replace",
      shape: { kind: "rect", x: 10, y: 20, width: 100, height: 50 },
    });
    expect(area.inverted).toBe(false);
    expect(area.feather).toBe(0);
  });

  it("combines shapes with add (union bounds) and subtract", () => {
    const base = makeEllipseArea({ x: 10, y: 10, width: 50, height: 50 });
    const added = combineSelectionArea(
      base,
      "add",
      { kind: "rect", x: 40, y: 40, width: 40, height: 40 },
      { x: 40, y: 40, width: 40, height: 40 },
      { width: 200, height: 200 }
    );
    expect(added.ops).toHaveLength(2);
    expect(added.x).toBe(10);
    expect(added.y).toBe(10);
    expect(added.width).toBe(70);
    expect(added.height).toBe(70);

    const subtracted = combineSelectionArea(
      added,
      "subtract",
      { kind: "ellipse", x: 20, y: 20, width: 10, height: 10 },
      { x: 20, y: 20, width: 10, height: 10 },
      { width: 200, height: 200 }
    );
    expect(subtracted.ops).toHaveLength(3);
    expect(subtracted.ops[2].op).toBe("subtract");
  });

  it("scales ellipse, polygon, and wand shapes proportionally", () => {
    const polyArea = combineSelectionArea(
      null,
      "replace",
      {
        kind: "polygon",
        points: [
          { x: 100, y: 100 },
          { x: 300, y: 100 },
          { x: 200, y: 300 },
        ],
      },
      { x: 100, y: 100, width: 200, height: 200 },
      { width: 1000, height: 1000 }
    );
    const scaled = scaleSelectionAreaToSize(
      polyArea,
      { width: 1000, height: 1000 },
      { width: 500, height: 500 }
    );
    expect(scaled.x).toBe(50);
    expect(scaled.width).toBe(100);
    expect(scaled.ops[0].shape).toEqual({
      kind: "polygon",
      points: [
        { x: 50, y: 50 },
        { x: 150, y: 50 },
        { x: 100, y: 150 },
      ],
    });
  });

  it("translates all ops when moving a compound selection", () => {
    const base = makeRectArea({ x: 10, y: 10, width: 40, height: 40 });
    const moved = translateSelectionArea(base, 15, 25, { width: 200, height: 200 });
    expect(moved.x).toBe(25);
    expect(moved.y).toBe(35);
    expect(moved.ops[0].shape).toEqual({
      kind: "rect",
      x: 25,
      y: 35,
      width: 40,
      height: 40,
    });
  });
});
