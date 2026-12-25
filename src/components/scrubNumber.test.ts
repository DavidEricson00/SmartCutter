import { describe, expect, it } from "vitest";
import {
  computeScrubValue,
  computeStepValue,
  parseCommittedNumber,
} from "./scrubNumber";

describe("ScrubNumberInput math", () => {
  it("scrubs left and right smoothly and clamps to min/max", () => {
    expect(
      computeScrubValue({ startValue: 50, deltaPx: 15, shiftKey: false, min: 0, max: 100 })
    ).toBe(55);
    expect(
      computeScrubValue({ startValue: 50, deltaPx: -18, shiftKey: false, min: 0, max: 100 })
    ).toBe(44);
    expect(
      computeScrubValue({ startValue: 5, deltaPx: -30, shiftKey: false, min: 0, max: 100 })
    ).toBe(0);
    expect(
      computeScrubValue({ startValue: 95, deltaPx: 60, shiftKey: false, min: 0, max: 100 })
    ).toBe(100);
  });

  it("accelerates 10x when Shift is held during scrub", () => {
    expect(
      computeScrubValue({ startValue: 20, deltaPx: 9, shiftKey: true, min: 0, max: 500 })
    ).toBe(50);
    expect(
      computeScrubValue({ startValue: 80, deltaPx: -9, shiftKey: true, min: 0, max: 500 })
    ).toBe(50);
  });

  it("adjusts with arrow keys by 1 or 10 with Shift respecting bounds", () => {
    expect(computeStepValue(10, 1, false, 0, 20)).toBe(11);
    expect(computeStepValue(10, -1, false, 0, 20)).toBe(9);
    expect(computeStepValue(10, 1, true, 0, 20)).toBe(20);
    expect(computeStepValue(5, -1, true, 0, 20)).toBe(0);
  });

  it("parses valid integers on Enter and rejects invalid text", () => {
    expect(parseCommittedNumber("42", 0, 100)).toBe(42);
    expect(parseCommittedNumber("999", 0, 254)).toBe(254);
    expect(parseCommittedNumber("-5", 1, 100)).toBe(1);
    expect(parseCommittedNumber("abc", 0, 100)).toBeNull();
    expect(parseCommittedNumber("", 0, 100)).toBeNull();
  });
});
