import { describe, expect, it, vi } from "vitest";
import {
  getMaxMipmapLevel,
  getMipmapDimensions,
  MipmapPyramid,
  selectMipmapLevel,
} from "./imageMipmap";

describe("imageMipmap", () => {
  it("always returns level 0 in pixel art mode regardless of zoom", () => {
    expect(selectMipmapLevel(0.05, 4000, 3000, true)).toBe(0);
    expect(selectMipmapLevel(0.25, 1024, 1024, true)).toBe(0);
    expect(selectMipmapLevel(1, 64, 64, true)).toBe(0);
    expect(selectMipmapLevel(8, 32, 32, true)).toBe(0);
  });

  it("returns level 0 when effective scale is >= 0.5", () => {
    expect(selectMipmapLevel(0.5, 4000, 3000, false)).toBe(0);
    expect(selectMipmapLevel(0.75, 4000, 3000, false)).toBe(0);
    expect(selectMipmapLevel(1.0, 4000, 3000, false)).toBe(0);
    expect(selectMipmapLevel(4.0, 4000, 3000, false)).toBe(0);
  });

  it("picks progressively deeper mipmap levels as zoom decreases", () => {
    // 4096x4096 -> maxLevel = 6 (4096 -> 2048 -> 1024 -> 512 -> 256 -> 128 -> 64)
    expect(getMaxMipmapLevel(4096, 4096)).toBe(6);
    expect(selectMipmapLevel(0.49, 4096, 4096, false)).toBe(1);
    expect(selectMipmapLevel(0.25, 4096, 4096, false)).toBe(2);
    expect(selectMipmapLevel(0.15, 4096, 4096, false)).toBe(2);
    expect(selectMipmapLevel(0.125, 4096, 4096, false)).toBe(3);
    expect(selectMipmapLevel(0.06, 4096, 4096, false)).toBe(4);
    expect(selectMipmapLevel(0.01, 4096, 4096, false)).toBe(6);
  });

  it("never creates mipmaps for small pixel-art-sized images (<= 64px)", () => {
    expect(getMaxMipmapLevel(16, 64)).toBe(0);
    expect(getMaxMipmapLevel(64, 64)).toBe(0);
    expect(selectMipmapLevel(0.2, 64, 64, false)).toBe(0);
  });

  it("keeps dimensions at least 1x1 on extreme aspect ratios", () => {
    expect(getMipmapDimensions(4, 2048, 3)).toEqual({ width: 1, height: 256 });
    expect(getMipmapDimensions(4000, 3000, 2)).toEqual({ width: 1000, height: 750 });
  });

  it("builds levels lazily, chains each level from the previous one, and disposes cleanly", () => {
    const fakeImg = {
      naturalWidth: 4000,
      naturalHeight: 3000,
    } as HTMLImageElement;

    const created: Array<{
      width: number;
      height: number;
      drawCalls: Array<{ src: unknown; w: number; h: number; smoothing: boolean; quality: string }>;
    }> = [];

    const factory = (width: number, height: number) => {
      const record = {
        width,
        height,
        drawCalls: [] as Array<{
          src: unknown;
          w: number;
          h: number;
          smoothing: boolean;
          quality: string;
        }>,
      };
      const ctx = {
        imageSmoothingEnabled: false,
        imageSmoothingQuality: "low",
        drawImage: vi.fn((src: unknown, _x: number, _y: number, w: number, h: number) => {
          record.drawCalls.push({
            src,
            w,
            h,
            smoothing: ctx.imageSmoothingEnabled,
            quality: ctx.imageSmoothingQuality,
          });
        }),
      };
      const canvas = {
        get width() {
          return record.width;
        },
        set width(v: number) {
          record.width = v;
        },
        get height() {
          return record.height;
        },
        set height(v: number) {
          record.height = v;
        },
        getContext: () => ctx,
      } as unknown as HTMLCanvasElement;
      created.push(record);
      return canvas;
    };

    const pyramid = new MipmapPyramid(fakeImg, factory);

    // At 100% zoom, no canvases are allocated
    expect(pyramid.getSourceForScale(1, false)).toBe(fakeImg);
    expect(pyramid.cachedLevelCount).toBe(1);
    expect(created).toHaveLength(0);

    // In pixel art mode at 10% zoom, still returns original without allocating
    expect(pyramid.getSourceForScale(0.1, true)).toBe(fakeImg);
    expect(created).toHaveLength(0);

    // At 20% zoom in normal mode, builds levels 1 (2000x1500) and 2 (1000x750)
    const lvl2 = pyramid.getSourceForScale(0.2, false);
    expect(pyramid.cachedLevelCount).toBe(3);
    expect(created).toHaveLength(2);
    expect(created[0].width).toBe(2000);
    expect(created[0].height).toBe(1500);
    expect(created[0].drawCalls[0]).toMatchObject({
      src: fakeImg,
      w: 2000,
      h: 1500,
      smoothing: true,
      quality: "high",
    });
    expect(created[1].width).toBe(1000);
    expect(created[1].height).toBe(750);
    // Level 2 draws from level 1 (not from the 4000x3000 original!)
    expect(created[1].drawCalls[0].src).not.toBe(fakeImg);

    // Requesting 22% reuses cached level 2 with zero new allocations
    expect(pyramid.getSourceForScale(0.22, false)).toBe(lvl2);
    expect(created).toHaveLength(2);

    // Dispose releases backing canvas sizes
    pyramid.dispose();
    expect(pyramid.cachedLevelCount).toBe(1);
    expect(created[0].width).toBe(0);
    expect(created[1].width).toBe(0);
  });
});
