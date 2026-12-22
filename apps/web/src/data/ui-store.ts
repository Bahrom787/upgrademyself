import { create } from 'zustand';

export type ToastKind = 'reward' | 'success' | 'info' | 'error';

export interface Toast {
  id: string;
  kind: ToastKind;
  /** Short system headline, e.g. "QUEST COMPLETED". */
  title: string;
  body?: string;
  action?: { label: string; run: () => void };
  durationMs: number;
}

export interface LevelUpEvent {
  from: number;
  to: number;
  skillPoints: number;
  rankFrom: string;
  rankTo: string;
}

interface UiState {
  toasts: Toast[];
  pushToast: (toast: Omit<Toast, 'id' | 'durationMs'> & { durationMs?: number }) => void;
  dismissToast: (id: string) => void;

  levelUp: LevelUpEvent | null;
  showLevelUp: (event: LevelUpEvent) => void;
  closeLevelUp: () => void;

  /** null = closed; questId null = creating a new quest. */
  questEditor: { questId: string | null } | null;
  openQuestEditor: (questId?: string) => void;
  closeQuestEditor: () => void;
}

const MAX_TOASTS = 4;

export const useUi = create<UiState>((set) => ({
  toasts: [],
  pushToast: (toast) =>
    set((state) => ({
      toasts: [
        ...state.toasts,
        { ...toast, id: crypto.randomUUID(), durationMs: toast.durationMs ?? 6000 },
      ].slice(-MAX_TOASTS),
    })),
  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) })),

  levelUp: null,
  showLevelUp: (event) => set({ levelUp: event }),
  closeLevelUp: () => set({ levelUp: null }),

  questEditor: null,
  openQuestEditor: (questId) => set({ questEditor: { questId: questId ?? null } }),
  closeQuestEditor: () => set({ questEditor: null }),
}));
