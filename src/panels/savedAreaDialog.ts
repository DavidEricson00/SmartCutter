import { SavedArea } from "../store/useEditorStore";

export function formatAreaCount(count: number): string {
  return count === 1 ? "1 área" : `${count} áreas`;
}

export function formatDeleteAreaMessage(area: SavedArea): string {
  return `Excluir "${area.name}" (${formatAreaCount(area.areas.length)})?`;
}

export interface DeleteConfirmState {
  pending: SavedArea | null;
}

export function requestDeleteArea(area: SavedArea): DeleteConfirmState {
  return { pending: area };
}

export function cancelDeleteArea(): DeleteConfirmState {
  return { pending: null };
}

export function confirmDeleteArea(
  state: DeleteConfirmState,
  deleteFn: (id: string) => void
): DeleteConfirmState {
  if (state.pending) {
    deleteFn(state.pending.id);
  }
  return { pending: null };
}
