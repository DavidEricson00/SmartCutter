import { describe, expect, it, vi } from "vitest";
import {
  cancelDeleteArea,
  confirmDeleteArea,
  formatAreaCount,
  formatDeleteAreaMessage,
  requestDeleteArea,
} from "./savedAreaDialog";
import { SavedArea } from "../store/useEditorStore";
import { makeRectArea } from "../tools/selection/selectionModel";

const SAMPLE_MULTI: SavedArea = {
  id: "set-1",
  name: "HUD Completo",
  areas: [
    makeRectArea({ x: 0, y: 0, width: 100, height: 40 }),
    makeRectArea({ x: 200, y: 0, width: 80, height: 40 }),
    makeRectArea({ x: 0, y: 500, width: 300, height: 60 }),
  ],
  sourceWidth: 1920,
  sourceHeight: 1080,
};

describe("saved area delete confirmation dialog", () => {
  it("formats area count and confirmation message with name and count", () => {
    expect(formatAreaCount(1)).toBe("1 área");
    expect(formatAreaCount(3)).toBe("3 áreas");
    expect(formatDeleteAreaMessage(SAMPLE_MULTI)).toBe(
      'Excluir "HUD Completo" (3 áreas)?'
    );
  });

  it("cancelling delete leaves the saved area untouched", () => {
    const deleteFn = vi.fn();
    let state = requestDeleteArea(SAMPLE_MULTI);
    expect(state.pending?.id).toBe("set-1");

    state = cancelDeleteArea();
    expect(state.pending).toBeNull();
    expect(deleteFn).not.toHaveBeenCalled();
  });

  it("confirming delete invokes deleteFn with the pending area id", () => {
    const deleteFn = vi.fn();
    let state = requestDeleteArea(SAMPLE_MULTI);
    state = confirmDeleteArea(state, deleteFn);
    expect(deleteFn).toHaveBeenCalledTimes(1);
    expect(deleteFn).toHaveBeenCalledWith("set-1");
    expect(state.pending).toBeNull();
  });
});
