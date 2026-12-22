/**
 * Every user action that changes data goes through here: call the core engine,
 * refresh the queries, then give feedback (toast, sound, level-up window).
 */
import * as core from '@system/core';
import type {
  AppSettings,
  Character,
  CharacterPatch,
  EditableStatus,
  Quest,
  QuestInput,
  SettingsPatch,
  Snapshot,
} from '@system/core';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useServices } from '@/app/services';
import { queryKeys } from './queries';
import { playSound, type SoundName } from './sound';
import { useUi } from './ui-store';

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function backupFilename(now: Date): string {
  const stamp = now.toISOString().slice(0, 19).replace(/[:T]/g, '-');
  return `system-backup-${stamp}.json`;
}

export function useActions() {
  const { storage } = useServices();
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMemo(() => {
    const ui = () => useUi.getState();
    const refresh = () => queryClient.invalidateQueries();
    const settings = () => queryClient.getQueryData<AppSettings>(queryKeys.settings);

    const sound = (name: SoundName): void => {
      const current = settings();
      if (current?.sound.enabled) playSound(name, current.sound.volume);
    };

    /** Runs an action; on failure shows an error toast and returns undefined. */
    async function attempt<T>(action: () => Promise<T>): Promise<T | undefined> {
      try {
        const result = await action();
        await refresh();
        return result;
      } catch (error) {
        console.error(error);
        ui().pushToast({ kind: 'error', title: t('toast.error'), body: t('toast.errorBody') });
        await refresh();
        return undefined;
      }
    }

    async function undoCompletion(completionId: string): Promise<void> {
      const result = await attempt(() => core.undoCompletion(storage, completionId, new Date()));
      if (result?.outcome !== 'undone') return;
      sound('undo');
      ui().pushToast({
        kind: 'info',
        title: t('toast.completionUndone'),
        body: result.quest?.title,
        durationMs: 3500,
      });
    }

    async function completeQuest(quest: Quest): Promise<void> {
      const result = await attempt(() => core.completeQuest(storage, quest.id, new Date()));
      if (!result) return;
      if (result.outcome === 'duplicate') {
        ui().pushToast({ kind: 'info', title: t('toast.alreadyCompleted'), durationMs: 3500 });
        return;
      }
      const rewards = [`+${result.quest.xpReward} XP`];
      if (result.credits > 0) rewards.push(`+${result.credits} SC`);
      ui().pushToast({
        kind: 'reward',
        title: t('toast.questCompleted'),
        body: `${result.quest.title} — ${rewards.join(', ')}`,
        action: { label: t('common.undo'), run: () => void undoCompletion(result.completion.id) },
        durationMs: 8000,
      });

      const xp = result.xp;
      if (xp && xp.levelDelta > 0) {
        sound('levelUp');
        ui().showLevelUp({
          from: xp.before.level,
          to: xp.after.level,
          skillPoints: xp.levelDelta * (settings()?.progression.skillPointsPerLevel ?? 0),
          rankFrom: xp.rankBefore.id,
          rankTo: xp.rankAfter.id,
        });
      } else {
        sound('complete');
      }
    }

    return {
      completeQuest,
      undoCompletion,

      createQuest: (input: QuestInput) =>
        attempt(() => core.createQuest(storage, input, new Date())),
      updateQuest: (id: string, input: QuestInput) =>
        attempt(() => core.updateQuest(storage, id, input, new Date())),
      setQuestStatus: (id: string, status: EditableStatus) =>
        attempt(() => core.setQuestStatus(storage, id, status, new Date())),
      toggleSubtask: (questId: string, subtaskId: string) =>
        attempt(() => core.toggleSubtask(storage, questId, subtaskId, new Date())),
      async deleteQuest(quest: Quest): Promise<void> {
        const done = await attempt(async () => {
          await core.deleteQuest(storage, quest.id);
          return true;
        });
        if (done) {
          ui().pushToast({
            kind: 'info',
            title: t('toast.questDeleted'),
            body: quest.title,
            durationMs: 3500,
          });
        }
      },

      updateCharacter: (patch: CharacterPatch | ((current: Character) => CharacterPatch)) =>
        attempt(() => core.updateCharacter(storage, patch, new Date())),
      addCustomClass: (name: string) =>
        attempt(() => core.addCustomClass(storage, name, new Date())),
      deleteCustomClass: (classId: string) =>
        attempt(async () => {
          await core.deleteCustomClass(storage, classId, new Date());
          return true;
        }),

      saveSettings: (patch: SettingsPatch | ((current: AppSettings) => SettingsPatch)) =>
        attempt(() => core.saveSettings(storage, patch, new Date())),

      /** Downloads a full backup file. */
      async exportData(): Promise<void> {
        const now = new Date();
        const snapshot = await attempt(() => core.exportSnapshot(storage, now));
        if (!snapshot) return;
        downloadJson(backupFilename(now), snapshot);
        ui().pushToast({ kind: 'success', title: t('toast.backupSaved'), durationMs: 3500 });
      },

      /** Replaces all data. A safety backup of the current data is downloaded first. */
      async importData(snapshot: Snapshot): Promise<boolean> {
        const now = new Date();
        const done = await attempt(async () => {
          const safety = await core.exportSnapshot(storage, now);
          downloadJson(`before-restore-${backupFilename(now)}`, safety);
          await core.importSnapshot(storage, snapshot);
          await core.initializeProfile(storage, new Date());
          return true;
        });
        if (done) ui().pushToast({ kind: 'success', title: t('toast.backupRestored') });
        return done === true;
      },

      /** Deletes every record and starts over with an empty profile. */
      async wipeAllData(): Promise<boolean> {
        const done = await attempt(async () => {
          await storage.clear();
          await core.initializeProfile(storage, new Date());
          return true;
        });
        if (done) window.location.hash = '#/';
        return done === true;
      },
    };
  }, [storage, queryClient, t]);
}

export type Actions = ReturnType<typeof useActions>;
