export interface ScrubOptions {
  startValue: number;
  deltaPx: number;
  shiftKey: boolean;
  min?: number;
  max?: number;
  pxPerStep?: number;
}

export function clampNumber(value: number, min = -Infinity, max = Infinity): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Computes the next integer value while scrubbing a label horizontally.
 * - Normal: 1 per `pxPerStep` pixels
 * - Shift: 10 per `pxPerStep` pixels
 */
export function computeScrubValue({
  startValue,
  deltaPx,
  shiftKey,
  min = 0,
  max = Infinity,
  pxPerStep = 3,
}: ScrubOptions): number {
  const step = shiftKey ? 10 : 1;
  const steps = Math.trunc(deltaPx / pxPerStep);
  return clampNumber(startValue + steps * step, min, max);
}

/**
 * Computes the next integer value for ArrowUp / ArrowDown adjustments.
 */
export function computeStepValue(
  currentValue: number,
  direction: 1 | -1,
  shiftKey: boolean,
  min = 0,
  max = Infinity
): number {
  const step = shiftKey ? 10 : 1;
  return clampNumber(currentValue + direction * step, min, max);
}

/**
 * Parses a typed draft string into a clamped integer, or returns null if invalid.
 */
export function parseCommittedNumber(
  draft: string,
  min = 0,
  max = Infinity
): number | null {
  const trimmed = draft.trim();
  if (trimmed === "" || !/^-?\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (Number.isNaN(parsed)) return null;
  return clampNumber(parsed, min, max);
}
