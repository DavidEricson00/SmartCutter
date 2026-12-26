export const MIN_MIPMAP_LONG_EDGE = 64;

export interface MipmapDimensions {
  width: number;
  height: number;
}

/**
 * Computes the maximum useful mipmap level for an image of the given dimensions.
 * Stops before the longest edge shrinks below MIN_MIPMAP_LONG_EDGE.
 */
export function getMaxMipmapLevel(width: number, height: number): number {
  let maxEdge = Math.max(width, height);
  let level = 0;
  while (maxEdge >= MIN_MIPMAP_LONG_EDGE * 2) {
    maxEdge = Math.round(maxEdge / 2);
    level += 1;
  }
  return level;
}

/**
 * Returns the pixel dimensions of mipmap `level` (0 = original).
 * Guarantees at least 1x1 even for extreme aspect ratios.
 */
export function getMipmapDimensions(
  width: number,
  height: number,
  level: number
): MipmapDimensions {
  let w = Math.max(1, Math.round(width));
  let h = Math.max(1, Math.round(height));
  for (let i = 0; i < level; i++) {
    w = Math.max(1, Math.round(w / 2));
    h = Math.max(1, Math.round(h / 2));
  }
  return { width: w, height: h };
}

/**
 * Selects which mipmap level to draw for the current effective display scale
 * (`zoom * devicePixelRatio`).
 *
 * - In Pixel Art mode, always returns level 0 (original image) so nearest-neighbor
 *   rendering stays crisp with zero blurring.
 * - For effectiveScale >= 0.5, returns level 0 (single-step high-quality bilinear
 *   downscaling handles 0.5x..1.0x without aliasing).
 * - For effectiveScale < 0.5, picks the highest level whose scale (1 / 2^k) is still
 *   >= effectiveScale, so the final drawImage always scales by a factor in [0.5, 1.0].
 */
export function selectMipmapLevel(
  effectiveScale: number,
  width: number,
  height: number,
  pixelArtMode: boolean
): number {
  if (pixelArtMode || !Number.isFinite(effectiveScale) || effectiveScale >= 0.5) {
    return 0;
  }
  const safeScale = Math.max(effectiveScale, 1e-4);
  const desired = Math.floor(Math.log2(1 / safeScale));
  const maxLevel = getMaxMipmapLevel(width, height);
  return Math.max(0, Math.min(desired, maxLevel));
}

export type CanvasFactory = (width: number, height: number) => HTMLCanvasElement;

function defaultCanvasFactory(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Lazily builds a 2x-stepped mipmap pyramid from an HTMLImageElement for smooth,
 * high-performance downscaling in HTML5 Canvas 2D without touching the original image.
 */
export class MipmapPyramid {
  private readonly levels: Array<HTMLImageElement | HTMLCanvasElement>;
  private readonly width: number;
  private readonly height: number;
  private readonly createCanvas: CanvasFactory;

  constructor(
    source: HTMLImageElement,
    createCanvas: CanvasFactory = defaultCanvasFactory
  ) {
    this.levels = [source];
    this.width = source.naturalWidth || source.width;
    this.height = source.naturalHeight || source.height;
    this.createCanvas = createCanvas;
  }

  get cachedLevelCount(): number {
    return this.levels.length;
  }

  getSourceForScale(
    effectiveScale: number,
    pixelArtMode: boolean
  ): HTMLImageElement | HTMLCanvasElement {
    const targetLevel = selectMipmapLevel(
      effectiveScale,
      this.width,
      this.height,
      pixelArtMode
    );
    if (targetLevel === 0) {
      return this.levels[0];
    }

    // Lazily build only the levels needed up to targetLevel
    for (let lvl = this.levels.length; lvl <= targetLevel; lvl++) {
      const prev = this.levels[lvl - 1];
      const { width, height } = getMipmapDimensions(this.width, this.height, lvl);
      const canvas = this.createCanvas(width, height);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        return prev;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(prev, 0, 0, width, height);
      this.levels.push(canvas);
    }

    return this.levels[targetLevel];
  }

  dispose(): void {
    // Release backing stores of generated canvases (keep level 0 untouched)
    for (let i = 1; i < this.levels.length; i++) {
      const canvas = this.levels[i] as HTMLCanvasElement;
      canvas.width = 0;
      canvas.height = 0;
    }
    this.levels.length = 1;
  }
}
