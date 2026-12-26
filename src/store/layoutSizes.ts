export const DEFAULT_TOOL_RAIL_WIDTH = 44;
export const MIN_TOOL_RAIL_WIDTH = 40;
export const MAX_TOOL_RAIL_WIDTH = 180;

export const DEFAULT_THUMB_STRIP_HEIGHT = 58;
export const MIN_THUMB_STRIP_HEIGHT = 44;
export const MAX_THUMB_STRIP_HEIGHT = 220;

const STORAGE_TOOL_RAIL_KEY = "smart-cutter.layout.toolRailWidth";
const STORAGE_THUMB_STRIP_KEY = "smart-cutter.layout.thumbStripHeight";

export function clampToolRailWidth(value: number, maxAllowed?: number): number {
  const upper =
    maxAllowed !== undefined
      ? Math.max(MIN_TOOL_RAIL_WIDTH, Math.min(MAX_TOOL_RAIL_WIDTH, Math.floor(maxAllowed)))
      : MAX_TOOL_RAIL_WIDTH;
  if (!Number.isFinite(value)) return DEFAULT_TOOL_RAIL_WIDTH;
  return Math.max(MIN_TOOL_RAIL_WIDTH, Math.min(upper, Math.round(value)));
}

export function clampThumbStripHeight(value: number, maxAllowed?: number): number {
  const upper =
    maxAllowed !== undefined
      ? Math.max(
          MIN_THUMB_STRIP_HEIGHT,
          Math.min(MAX_THUMB_STRIP_HEIGHT, Math.floor(maxAllowed))
        )
      : MAX_THUMB_STRIP_HEIGHT;
  if (!Number.isFinite(value)) return DEFAULT_THUMB_STRIP_HEIGHT;
  return Math.max(MIN_THUMB_STRIP_HEIGHT, Math.min(upper, Math.round(value)));
}

export function loadLayoutSizes(): {
  toolRailWidth: number;
  thumbStripHeight: number;
} {
  try {
    const rawRail = localStorage.getItem(STORAGE_TOOL_RAIL_KEY);
    const rawThumb = localStorage.getItem(STORAGE_THUMB_STRIP_KEY);
    return {
      toolRailWidth:
        rawRail !== null
          ? clampToolRailWidth(Number(rawRail))
          : DEFAULT_TOOL_RAIL_WIDTH,
      thumbStripHeight:
        rawThumb !== null
          ? clampThumbStripHeight(Number(rawThumb))
          : DEFAULT_THUMB_STRIP_HEIGHT,
    };
  } catch {
    return {
      toolRailWidth: DEFAULT_TOOL_RAIL_WIDTH,
      thumbStripHeight: DEFAULT_THUMB_STRIP_HEIGHT,
    };
  }
}

export function persistToolRailWidth(width: number): void {
  try {
    localStorage.setItem(STORAGE_TOOL_RAIL_KEY, String(width));
  } catch {
    // Ignore in non-browser environments
  }
}

export function persistThumbStripHeight(height: number): void {
  try {
    localStorage.setItem(STORAGE_THUMB_STRIP_KEY, String(height));
  } catch {
    // Ignore in non-browser environments
  }
}
