import type { QuestInput } from '@system/core';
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
  /**
   * A by-product of an action (an achievement). It never pushes the result of the action, with
   * its "Undo", off the screen: when there is no room it waits for a free place.
   */
  background?: boolean;
}

export interface LevelUpEvent {
  from: number;
  to: number;
  skillPoints: number;
  rankFrom: string;
  rankTo: string;
}

/** Links a new quest starts with when it is created from a skill, goal or campaign stage. */
export interface QuestPreset {
  skillIds?: string[];
  goalId?: string;
  campaignId?: string;
  stageId?: string;
  projectId?: string;
  title?: string;
  /** Board item the new quest is created from; it gets linked to the quest. */
  projectItemId?: string;
  /** A saved quest form to start from. */
  template?: QuestInput;
  bossId?: string;
}

/** What a new calendar event starts with. */
export interface EventPreset {
  date?: string;
  startTime?: string;
  endTime?: string;
  questId?: string;
  title?: string;
}

interface UiState {
  /** Command palette (Ctrl/Cmd+K). */
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;

  toasts: Toast[];
  /** Background toasts that found no room yet, oldest first. */
  waitingToasts: Toast[];
  pushToast: (toast: Omit<Toast, 'id' | 'durationMs'> & { durationMs?: number }) => void;
  dismissToast: (id: string) => void;
  /** While true (a focus session is running) only error toasts appear. */
  quiet: boolean;
  setQuiet: (quiet: boolean) => void;

  levelUp: LevelUpEvent | null;
  showLevelUp: (event: LevelUpEvent) => void;
  closeLevelUp: () => void;

  /** null = closed; questId null = creating a new quest (optionally pre-linked). */
  questEditor: { questId: string | null; preset: QuestPreset } | null;
  openQuestEditor: (questId?: string, preset?: QuestPreset) => void;
  closeQuestEditor: () => void;

  /** Skill details window. */
  skillDetailId: string | null;
  openSkillDetail: (skillId: string) => void;
  closeSkillDetail: () => void;

  /** null = closed; skillId null = creating a new skill. */
  skillEditor: { skillId: string | null } | null;
  openSkillEditor: (skillId?: string) => void;
  closeSkillEditor: () => void;

  /** null = closed; eventId null = creating. `date` is the occurrence that was opened. */
  eventEditor: { eventId: string | null; date: string | null; preset: EventPreset } | null;
  openEventEditor: (eventId?: string | null, date?: string | null, preset?: EventPreset) => void;
  closeEventEditor: () => void;
  projectEditor: { projectId: string | null } | null;
  openProjectEditor: (projectId?: string) => void;
  closeProjectEditor: () => void;
  habitEditor: { habitId: string | null } | null;
  openHabitEditor: (habitId?: string) => void;
  closeHabitEditor: () => void;
  /** null = closed; id null = creating. */
  goalEditor: { goalId: string | null } | null;
  openGoalEditor: (goalId?: string) => void;
  closeGoalEditor: () => void;
  campaignEditor: { campaignId: string } | null;
  openCampaignEditor: (campaignId: string) => void;
  closeCampaignEditor: () => void;

  /** Skills that just gained a level — the skill map plays their animation once. */
  recentSkillUps: string[];
  markSkillUps: (skillIds: string[]) => void;
  clearSkillUps: () => void;
}

const MAX_TOASTS = 4;

type ToastState = Pick<UiState, 'toasts' | 'waitingToasts'>;

/** Moves waiting toasts onto the screen while there is room. */
function fillToasts({ toasts, waitingToasts }: ToastState): ToastState {
  const room = Math.max(0, MAX_TOASTS - toasts.length);
  return {
    toasts: [...toasts, ...waitingToasts.slice(0, room)],
    waitingToasts: waitingToasts.slice(room),
  };
}

function addToast({ toasts, waitingToasts }: ToastState, toast: Toast): ToastState {
  if (toast.background) {
    return fillToasts({ toasts, waitingToasts: [...waitingToasts, toast] });
  }
  if (toasts.length < MAX_TOASTS) return { toasts: [...toasts, toast], waitingToasts };
  // Full: a background toast steps back into the queue; without one, the oldest toast leaves.
  const displaced = toasts.findLast((item) => item.background);
  return displaced
    ? {
        toasts: [...toasts.filter((item) => item !== displaced), toast],
        waitingToasts: [displaced, ...waitingToasts],
      }
    : { toasts: [...toasts, toast].slice(-MAX_TOASTS), waitingToasts };
}

export const useUi = create<UiState>((set) => ({
  paletteOpen: false,
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),

  toasts: [],
  waitingToasts: [],
  quiet: false,
  setQuiet: (quiet) => set((state) => ({ quiet, ...(quiet ? {} : fillToasts(state)) })),
  pushToast: (toast) =>
    set((state) =>
      // During a focus session only problems are shown.
      state.quiet && toast.kind !== 'error'
        ? {}
        : addToast(state, {
            ...toast,
            id: crypto.randomUUID(),
            durationMs: toast.durationMs ?? 6000,
          }),
    ),
  dismissToast: (id) =>
    set((state) => {
      const toasts = state.toasts.filter((item) => item.id !== id);
      return state.quiet ? { toasts } : fillToasts({ ...state, toasts });
    }),

  levelUp: null,
  showLevelUp: (event) => set({ levelUp: event }),
  closeLevelUp: () => set({ levelUp: null }),

  questEditor: null,
  openQuestEditor: (questId, preset) =>
    set({ questEditor: { questId: questId ?? null, preset: preset ?? {} } }),
  closeQuestEditor: () => set({ questEditor: null }),

  skillDetailId: null,
  openSkillDetail: (skillId) => set({ skillDetailId: skillId }),
  closeSkillDetail: () => set({ skillDetailId: null }),

  skillEditor: null,
  openSkillEditor: (skillId) =>
    set({ skillEditor: { skillId: skillId ?? null }, skillDetailId: null }),
  closeSkillEditor: () => set({ skillEditor: null }),

  eventEditor: null,
  openEventEditor: (eventId, date, preset) =>
    set({ eventEditor: { eventId: eventId ?? null, date: date ?? null, preset: preset ?? {} } }),
  closeEventEditor: () => set({ eventEditor: null }),
  projectEditor: null,
  openProjectEditor: (projectId) => set({ projectEditor: { projectId: projectId ?? null } }),
  closeProjectEditor: () => set({ projectEditor: null }),
  habitEditor: null,
  openHabitEditor: (habitId) => set({ habitEditor: { habitId: habitId ?? null } }),
  closeHabitEditor: () => set({ habitEditor: null }),
  goalEditor: null,
  openGoalEditor: (goalId) => set({ goalEditor: { goalId: goalId ?? null } }),
  closeGoalEditor: () => set({ goalEditor: null }),
  campaignEditor: null,
  openCampaignEditor: (campaignId) => set({ campaignEditor: { campaignId } }),
  closeCampaignEditor: () => set({ campaignEditor: null }),

  recentSkillUps: [],
  markSkillUps: (skillIds) =>
    set((state) => ({ recentSkillUps: [...new Set([...state.recentSkillUps, ...skillIds])] })),
  clearSkillUps: () => set({ recentSkillUps: [] }),
}));
