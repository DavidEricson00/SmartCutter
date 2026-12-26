import { beforeEach, describe, expect, it } from "vitest";
import {
  clampThumbStripHeight,
  clampToolRailWidth,
  DEFAULT_THUMB_STRIP_HEIGHT,
  DEFAULT_TOOL_RAIL_WIDTH,
  MAX_THUMB_STRIP_HEIGHT,
  MAX_TOOL_RAIL_WIDTH,
  MIN_THUMB_STRIP_HEIGHT,
  MIN_TOOL_RAIL_WIDTH,
} from "./layoutSizes";
import { ImageInfo, useEditorStore } from "./useEditorStore";

const IMG_1000: ImageInfo = {
  path: "/tmp/mil1.jpg",
  fileName: "mil1.jpg",
  stem: "mil1",
  width: 1000,
  height: 1000,
  format: "JPEG",
};

describe("layout sizes, splitters clamping, resetLayout, and real viewport fit", () => {
  beforeEach(() => {
    const s = useEditorStore.getState();
    s.clearImage();
    s.resetLayout();
  });

  it("clamps toolRailWidth and thumbStripHeight within min, max and dynamic limits", () => {
    expect(clampToolRailWidth(10)).toBe(MIN_TOOL_RAIL_WIDTH);
    expect(clampToolRailWidth(500)).toBe(MAX_TOOL_RAIL_WIDTH);
    expect(clampToolRailWidth(150, 120)).toBe(120);
    expect(clampToolRailWidth(Number.NaN)).toBe(DEFAULT_TOOL_RAIL_WIDTH);

    expect(clampThumbStripHeight(10)).toBe(MIN_THUMB_STRIP_HEIGHT);
    expect(clampThumbStripHeight(600)).toBe(MAX_THUMB_STRIP_HEIGHT);
    expect(clampThumbStripHeight(200, 160)).toBe(160);
    expect(clampThumbStripHeight(Number.NaN)).toBe(DEFAULT_THUMB_STRIP_HEIGHT);
  });

  it("updates layout sizes in store and restores defaults via resetLayout", () => {
    useEditorStore.getState().setToolRailWidth(130);
    useEditorStore.getState().setThumbStripHeight(124);
    expect(useEditorStore.getState().toolRailWidth).toBe(130);
    expect(useEditorStore.getState().thumbStripHeight).toBe(124);

    useEditorStore.getState().resetLayout();
    expect(useEditorStore.getState().toolRailWidth).toBe(DEFAULT_TOOL_RAIL_WIDTH);
    expect(useEditorStore.getState().thumbStripHeight).toBe(
      DEFAULT_THUMB_STRIP_HEIGHT
    );
  });

  it("computes real fit zoom for a full viewport instead of collapsing to 6%", () => {
    useEditorStore.getState().setViewportSize({ width: 1300, height: 760 });
    useEditorStore.getState().setImage(IMG_1000);

    // (760 - 80) / 1000 = 0.68 -> 68%
    const zoomPercent = Math.round(useEditorStore.getState().zoom * 100);
    expect(zoomPercent).toBe(68);
  });
});
