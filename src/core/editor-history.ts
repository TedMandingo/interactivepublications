import type { Page, Section } from './types.ts';

export type ChangeKind = 'edit' | 'add' | 'move' | 'delete' | 'ai' | 'style';

export type ChangeMeta = {
  label: string;
  detail?: string;
  kind?: ChangeKind;
  sectionId?: string;
  controlKey?: string;
};

export type HistoryEntry = {
  id: string;
  label: string;
  detail?: string;
  kind: ChangeKind;
  sectionId?: string;
  controlKey?: string;
  tweakCount: number;
  createdAt: number;
  updatedAt: number;
  timeLabel: string;
};

export type EditorHistorySnapshot = {
  currentPage: Page;
  undoStack: Page[];
  redoStack: Page[];
  chatHistory: HistoryEntry[];
  redoHistory: HistoryEntry[];
};

export const COALESCE_WINDOW_MS = 5000;

function formatHistoryTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/**
 * Applies a committed page change, collapsing repeated tweaks to the same controlKey
 * within COALESCE_WINDOW_MS into one undo step and one history row.
 */
export function applyCommittedChange(
  state: EditorHistorySnapshot,
  nextPage: Page,
  meta: ChangeMeta,
  now = Date.now(),
): {
  page: Page;
  undoStack: Page[];
  redoStack: Page[];
  chatHistory: HistoryEntry[];
  redoHistory: HistoryEntry[];
  coalesced: boolean;
} {
  const prevTop = state.chatHistory[state.chatHistory.length - 1];
  const canCoalesce = Boolean(
    meta.controlKey &&
      prevTop?.controlKey &&
      prevTop.controlKey === meta.controlKey &&
      state.undoStack.length > 0 &&
      now - prevTop.updatedAt < COALESCE_WINDOW_MS,
  );

  if (canCoalesce && prevTop) {
    const updatedEntry: HistoryEntry = {
      ...prevTop,
      label: meta.label,
      detail: meta.detail,
      tweakCount: prevTop.tweakCount + 1,
      updatedAt: now,
      timeLabel: formatHistoryTime(now),
    };
    return {
      page: nextPage,
      undoStack: state.undoStack,
      redoStack: [],
      chatHistory: [...state.chatHistory.slice(0, -1), updatedEntry],
      redoHistory: [],
      coalesced: true,
    };
  }

  const entry: HistoryEntry = {
    id: `chg-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    label: meta.label,
    detail: meta.detail,
    kind: meta.kind ?? 'edit',
    sectionId: meta.sectionId,
    controlKey: meta.controlKey,
    tweakCount: 1,
    createdAt: now,
    updatedAt: now,
    timeLabel: formatHistoryTime(now),
  };

  return {
    page: nextPage,
    undoStack: [...state.undoStack.slice(-29), state.currentPage],
    redoStack: [],
    chatHistory: [...state.chatHistory.slice(-29), entry],
    redoHistory: [],
    coalesced: false,
  };
}

/** Undoes the latest change in undoStack + chatHistory while preserving redo history. */
export function stepUndoChange(state: EditorHistorySnapshot): {
  page: Page;
  undoStack: Page[];
  redoStack: Page[];
  chatHistory: HistoryEntry[];
  redoHistory: HistoryEntry[];
  undoneEntry?: HistoryEntry;
} | null {
  if (!state.undoStack.length) return null;
  const prevPage = state.undoStack[state.undoStack.length - 1];
  const topEntry = state.chatHistory[state.chatHistory.length - 1];
  return {
    page: prevPage,
    undoStack: state.undoStack.slice(0, -1),
    redoStack: [...state.redoStack, state.currentPage],
    chatHistory: topEntry ? state.chatHistory.slice(0, -1) : state.chatHistory,
    redoHistory: topEntry ? [...state.redoHistory, topEntry] : state.redoHistory,
    undoneEntry: topEntry,
  };
}

/** Redoes the latest undone change in redoStack + redoHistory. */
export function stepRedoChange(state: EditorHistorySnapshot): {
  page: Page;
  undoStack: Page[];
  redoStack: Page[];
  chatHistory: HistoryEntry[];
  redoHistory: HistoryEntry[];
} | null {
  if (!state.redoStack.length) return null;
  const nextPage = state.redoStack[state.redoStack.length - 1];
  const nextEntry = state.redoHistory[state.redoHistory.length - 1];
  return {
    page: nextPage,
    undoStack: [...state.undoStack, state.currentPage],
    redoStack: state.redoStack.slice(0, -1),
    chatHistory: nextEntry ? [...state.chatHistory, nextEntry] : state.chatHistory,
    redoHistory: nextEntry ? state.redoHistory.slice(0, -1) : state.redoHistory,
  };
}

/** Reorders a section before or after a target section ID, returning null if order is unchanged. */
export function reorderSectionsRelative(
  sections: Section[],
  fromSectionId: string,
  targetSectionId: string,
  position: 'before' | 'after',
): Section[] | null {
  const fromIdx = sections.findIndex((s) => s.id === fromSectionId);
  const origTargetIdx = sections.findIndex((s) => s.id === targetSectionId);
  if (fromIdx === -1 || origTargetIdx === -1 || fromSectionId === targetSectionId) return null;
  const copy = [...sections];
  const [moved] = copy.splice(fromIdx, 1);
  const targetIdx = copy.findIndex((s) => s.id === targetSectionId);
  if (targetIdx === -1) return null;
  copy.splice(position === 'before' ? targetIdx : targetIdx + 1, 0, moved);
  const unchanged = copy.every((s, idx) => s.id === sections[idx].id);
  return unchanged ? null : copy;
}
