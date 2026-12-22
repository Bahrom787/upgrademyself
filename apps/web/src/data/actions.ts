/**
 * Every user action that changes data goes through here: call the core engine,
 * refresh the queries, then give feedback (toast, sound, level-up window).
 */
import * as core from '@system/core';
import type {
  AppSettings,
  Campaign,
  CampaignInput,
  Character,
  CharacterPatch,
  EditableStatus,
  Book,
  BookInput,
  BookStatus,
  CalendarEvent,
  CalendarEventInput,
  Goal,
  GoalInput,
  Habit,
  HabitInput,
  HabitStatus,
  Note,
  NoteInput,
  Upgrade,
  Project,
  ProjectItem,
  ProjectItemInput,
  ProjectInput,
  Quest,
  QuestInput,
  SettingsPatch,
  Skill,
  SkillCategoryId,
  SkillInput,
  Snapshot,
} from '@system/core';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import {
  backupReminderDue,
  lastReminderAt,
  markBackupSaved,
  markReminded,
  useBackupInfo,
} from './backup-reminder';
import { useTranslation } from 'react-i18next';
import { useServices } from '@/app/services';
import { queryKeys } from './queries';
import { playSound, type SoundName } from './sound';
import { useUi } from './ui-store';

export function downloadJson(filename: string, data: unknown): void {
  downloadText(filename, JSON.stringify(data, null, 2), 'application/json');
}

export function downloadText(filename: string, text: string, type: string): void {
  const blob = new Blob([text], { type });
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

/** Shared by every component: achievements are evaluated strictly one at a time. */
let achievementQueue: Promise<void> = Promise.resolve();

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
        // Counted in the background: the action's own result must not wait for it.
        void announceAchievements();
        return result;
      } catch (error) {
        console.error(error);
        ui().pushToast({ kind: 'error', title: t('toast.error'), body: t('toast.errorBody') });
        await refresh();
        return undefined;
      }
    }

    /** Records achievements the last action has just earned and says so. */
    function announceAchievements(): Promise<void> {
      // One evaluation at a time, so two quick actions never count the same thing twice.
      achievementQueue = achievementQueue.then(evaluateAndAnnounce);
      return achievementQueue;
    }

    async function evaluateAndAnnounce(): Promise<void> {
      try {
        const earned = await core.evaluateAchievements(storage, new Date());
        const language = settings()?.language ?? 'ru';
        const name = (def: (typeof earned)[number]) =>
          def.name[language === 'en' ? 0 : language === 'ru' ? 1 : 2];
        if (earned.length > 3) {
          // Many at once (for example right after an update): one summary, not a wall of toasts.
          ui().pushToast({
            kind: 'reward',
            title: t('toast.achievement'),
            body: t('toast.achievementsMany', {
              count: earned.length,
              credits: earned.reduce((sum, def) => sum + def.credits, 0),
            }),
            durationMs: 7000,
          });
        } else {
          for (const def of earned) {
            ui().pushToast({
              kind: 'reward',
              title: t('toast.achievement'),
              body: `${name(def)} — +${def.credits} SC`,
              durationMs: 7000,
            });
          }
        }
        if (earned.length > 0) await refresh();
      } catch (error) {
        // Achievements are a bonus: a failure here must never break the action itself.
        console.error(error);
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
      const questsBefore = queryClient.getQueryData<Quest[]>(queryKeys.quests);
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

      const leveled = result.skills.filter((skill) => skill.levelAfter > skill.levelBefore);
      for (const skill of leveled) {
        ui().pushToast({
          kind: 'reward',
          title: t('toast.skillUp'),
          body: t('toast.skillUpBody', { name: skill.name, level: skill.levelAfter }),
          durationMs: 7000,
        });
      }
      if (leveled.length > 0) ui().markSkillUps(leveled.map((skill) => skill.skillId));

      await announceStage(result.quest, questsBefore);
      celebrate(result.xp);
    }

    /** Level-up window when a reward crossed a level, otherwise the completion sound. */
    function celebrate(xp: core.XpChange | null): void {
      if (xp && xp.levelDelta > 0) {
        void core
          .notify(
            storage,
            {
              kind: 'level',
              title: t('notify.level', { level: xp.after.level }),
              link: '/profile',
            },
            new Date(),
          )
          .then(refresh, () => undefined);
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

    /** Says so when completing this quest has just passed its campaign stage. */
    async function announceStage(quest: Quest, questsBefore: Quest[] | undefined): Promise<void> {
      if (!quest.campaignId || !quest.stageId) return;
      const campaign = await storage.get('campaigns', quest.campaignId);
      if (!campaign) return;
      const passed = (quests: readonly Quest[]): boolean =>
        core
          .campaignProgress(campaign, quests)
          .stages.find((item) => item.stage.id === quest.stageId)?.passed ?? false;
      if (questsBefore && passed(questsBefore)) return;
      if (!passed(await storage.getAll('quests'))) return;
      const stage = campaign.chapters
        .flatMap((chapter) => chapter.stages)
        .find((item) => item.id === quest.stageId);
      ui().pushToast({
        kind: 'reward',
        title: t('toast.stagePassed'),
        body: `${campaign.title} — ${stage?.title ?? ''}`,
        durationMs: 7000,
      });
    }

    /** Adds a notification when the data has gone a while without a backup file. */
    async function remindAboutBackup(): Promise<void> {
      try {
        const now = new Date();
        const ledger = await storage.getAll('xpTransactions');
        const firstRecordAt = ledger.reduce<string | null>(
          (oldest, entry) => (!oldest || entry.createdAt < oldest ? entry.createdAt : oldest),
          null,
        );
        const due = backupReminderDue({
          now,
          firstRecordAt,
          lastBackupAt: useBackupInfo.getState().lastBackupAt,
          lastReminderAt: lastReminderAt(),
        });
        if (!due) return;
        await core.notify(
          storage,
          {
            kind: 'system',
            title: t('notify.backup.title'),
            body: t('notify.backup.body'),
            link: '/settings',
          },
          now,
        );
        markReminded(now);
        await refresh();
      } catch (error) {
        console.error(error);
      }
    }

    return {
      completeQuest,
      undoCompletion,
      remindAboutBackup,
      /** Counts achievements already earned by existing data, e.g. after an update. */
      syncAchievements: announceAchievements,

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

      createGoal: (input: GoalInput) => attempt(() => core.createGoal(storage, input, new Date())),
      /** Returns 'cycle' when the goal would become a step toward itself. */
      async updateGoal(
        id: string,
        patch: Partial<GoalInput> | ((current: Goal) => Partial<GoalInput>),
      ): Promise<Goal | 'cycle' | undefined> {
        try {
          const saved = await core.updateGoal(storage, id, patch, new Date());
          await refresh();
          return saved;
        } catch (error) {
          await refresh();
          const cycle = error instanceof core.GoalCycleError;
          if (!cycle) console.error(error);
          ui().pushToast({
            kind: 'error',
            title: t(cycle ? 'goals.cycle' : 'toast.error'),
            body: cycle ? undefined : t('toast.errorBody'),
          });
          return cycle ? 'cycle' : undefined;
        }
      },
      setGoalStatus: (id: string, status: 'active' | 'paused' | 'archived') =>
        attempt(() => core.setGoalStatus(storage, id, status, new Date())),
      async reopenGoal(id: string): Promise<void> {
        const result = await attempt(() => core.reopenGoal(storage, id, new Date()));
        if (result?.outcome === 'reopened') {
          sound('undo');
          ui().pushToast({
            kind: 'info',
            title: t('goals.reopened'),
            body: result.goal.title,
            durationMs: 3500,
          });
        }
      },
      async achieveGoal(goal: Goal): Promise<void> {
        const result = await attempt(() => core.achieveGoal(storage, goal.id, new Date()));
        if (result?.outcome !== 'achieved') return;
        const rewards = [`+${goal.xpReward} XP`];
        if (goal.creditReward > 0) rewards.push(`+${goal.creditReward} SC`);
        ui().pushToast({
          kind: 'reward',
          title: t('toast.goalAchieved'),
          body: `${goal.title} — ${rewards.join(', ')}`,
          action: {
            label: t('common.undo'),
            run: () => void core.reopenGoal(storage, goal.id, new Date()).then(refresh),
          },
          durationMs: 8000,
        });
        celebrate(result.xp);
      },
      async deleteGoal(goal: Goal): Promise<void> {
        const done = await attempt(async () => {
          await core.deleteGoal(storage, goal.id, new Date());
          return true;
        });
        if (done) {
          ui().pushToast({
            kind: 'info',
            title: t('goals.deleted'),
            body: goal.title,
            durationMs: 3500,
          });
        }
      },
      /** Adds the starter goals that are not on the list yet (matched by title). */
      async addStarterGoals(): Promise<void> {
        const language = settings()?.language ?? 'ru';
        const added = await attempt(async () => {
          const existing = new Set((await storage.getAll('goals')).map((goal) => goal.title));
          let count = 0;
          for (const input of core.starterGoals(language)) {
            if (existing.has(input.title)) continue;
            await core.createGoal(storage, input, new Date());
            count += 1;
          }
          return count;
        });
        if (added !== undefined) {
          ui().pushToast({
            kind: 'success',
            title: t('goals.starter.added', { count: added }),
            durationMs: 3500,
          });
        }
      },

      createCampaign: (input: CampaignInput) =>
        attempt(() => core.createCampaign(storage, input, new Date())),
      updateCampaign: (
        id: string,
        patch: Partial<CampaignInput> | ((current: Campaign) => Partial<CampaignInput>),
      ) => attempt(() => core.updateCampaign(storage, id, patch, new Date())),
      toggleStage: (campaignId: string, stageId: string) =>
        attempt(() => core.toggleStage(storage, campaignId, stageId, new Date())),
      setCampaignStatus: (id: string, status: 'active' | 'paused' | 'archived') =>
        attempt(() => core.setCampaignStatus(storage, id, status, new Date())),
      async completeCampaign(campaign: Campaign): Promise<void> {
        const result = await attempt(() => core.completeCampaign(storage, campaign.id, new Date()));
        if (result?.outcome !== 'completed') return;
        const rewards = [`+${campaign.xpReward} XP`];
        if (campaign.creditReward > 0) rewards.push(`+${campaign.creditReward} SC`);
        ui().pushToast({
          kind: 'reward',
          title: t('toast.campaignCompleted'),
          body: `${campaign.title} — ${rewards.join(', ')}`,
          durationMs: 9000,
        });
        celebrate(result.xp);
      },
      async reopenCampaign(id: string): Promise<void> {
        const result = await attempt(() => core.reopenCampaign(storage, id, new Date()));
        if (result?.outcome === 'reopened') {
          sound('undo');
          ui().pushToast({
            kind: 'info',
            title: t('campaigns.reopened'),
            body: result.campaign.title,
            durationMs: 3500,
          });
        }
      },
      async deleteCampaign(campaign: Campaign): Promise<void> {
        const done = await attempt(async () => {
          await core.deleteCampaign(storage, campaign.id, new Date());
          return true;
        });
        if (done) {
          ui().pushToast({
            kind: 'info',
            title: t('campaigns.deleted'),
            body: campaign.title,
            durationMs: 3500,
          });
        }
      },

      // ── Notifications ──
      markNotificationsRead: (id: string | null) =>
        attempt(async () => {
          await core.markNotificationsRead(storage, id, new Date());
          return true;
        }),
      deleteNotifications: (id: string | null) =>
        attempt(async () => {
          await core.deleteNotifications(storage, id);
          return true;
        }),

      // ── Challenges ──
      createChallenge: (input: core.ChallengeInput) =>
        attempt(() => core.createChallenge(storage, input, new Date())),
      deleteChallenge: (id: string) =>
        attempt(async () => {
          await core.deleteChallenge(storage, id);
          return true;
        }),
      async claimChallenge(challenge: core.Challenge, data: core.ChallengeData): Promise<void> {
        const result = await attempt(() =>
          core.claimChallenge(storage, challenge.id, data, new Date()),
        );
        if (!result?.xp) return;
        ui().pushToast({
          kind: 'reward',
          title: t('toast.challengeDone'),
          body: `${challenge.title} — +${result.xp.transaction.amount} XP`,
        });
        celebrate(result.xp);
      },

      // ── Bosses ──
      createBoss: (input: core.BossInput) =>
        attempt(() => core.createBoss(storage, input, new Date())),
      updateBoss: (id: string, patch: Partial<core.BossInput>) =>
        attempt(() => core.updateBoss(storage, id, patch, new Date())),
      deleteBoss: (id: string) =>
        attempt(async () => {
          await core.deleteBoss(storage, id, new Date());
          return true;
        }),
      async defeatBoss(boss: core.Boss): Promise<void> {
        const result = await attempt(() => core.defeatBoss(storage, boss.id, new Date()));
        if (!result?.xp) return;
        ui().pushToast({
          kind: 'reward',
          title: t('toast.bossDefeated'),
          body: `${boss.name} — +${result.xp.transaction.amount} XP`,
        });
        celebrate(result.xp);
      },

      // ── Reward shop ──
      saveShopItem: (id: string | null, input: core.ShopItemInput) =>
        attempt(() => core.saveShopItem(storage, id, input, new Date())),
      deleteShopItem: (id: string) =>
        attempt(async () => {
          await core.deleteShopItem(storage, id);
          return true;
        }),
      async buyShopItem(item: core.ShopItem): Promise<void> {
        const bought = await attempt(() => core.buyShopItem(storage, item.id, new Date()));
        if (bought) {
          sound('complete');
          ui().pushToast({
            kind: 'success',
            title: t('toast.rewardBought'),
            body: item.name,
            durationMs: 4000,
          });
        }
      },
      useInventoryItem: (id: string) =>
        attempt(() => core.useInventoryItem(storage, id, new Date())),
      refundInventoryItem: (id: string) =>
        attempt(() => core.refundInventoryItem(storage, id, new Date())),

      // ── SYSTEM AI ──
      async saveAiProvider(
        id: string | null,
        draft: core.ProviderDraft,
      ): Promise<core.AiProvider | null> {
        try {
          const saved = await core.saveProvider(storage, id, draft, new Date());
          await refresh();
          return saved;
        } catch (error) {
          if (error instanceof core.ProviderUrlError) return null;
          ui().pushToast({ kind: 'error', title: t('toast.error'), body: t('toast.errorBody') });
          return null;
        }
      },
      deleteAiProvider: (id: string) =>
        attempt(async () => {
          await core.deleteProvider(storage, id, new Date());
          return true;
        }),
      saveAiSettings: (patch: Partial<AppSettings['ai']>) =>
        attempt(() =>
          core.saveSettings(
            storage,
            (current) => ({ ai: { ...current.ai, ...patch } }),
            new Date(),
          ),
        ),
      createAiConversation: (title: string) =>
        attempt(() => core.createConversation(storage, title, new Date())),
      deleteAiConversation: (id: string) =>
        attempt(async () => {
          await core.deleteConversation(storage, id);
          return true;
        }),
      appendAiMessage: (input: Parameters<typeof core.appendMessage>[1]) =>
        attempt(() => core.appendMessage(storage, input, new Date())),
      /** Carries out a suggestion the user has just approved. */
      async applyAiAction(messageId: string, action: core.AiAction): Promise<void> {
        const applied = await attempt(() =>
          core.applyAiAction(storage, messageId, action.id, new Date()),
        );
        if (applied) {
          ui().pushToast({
            kind: 'success',
            title: t(`ai.applied.${action.kind}`),
            body: action.summary,
            durationMs: 3500,
          });
        }
      },
      dismissAiAction: (messageId: string, action: core.AiAction) =>
        attempt(() => core.dismissAiAction(storage, messageId, action.id)),
      addAiMemory: (text: string) => attempt(() => core.addMemory(storage, text, new Date())),
      deleteAiMemory: (id: string) =>
        attempt(async () => {
          await core.deleteMemory(storage, id);
          return true;
        }),

      // ── Skill-point upgrades ──
      async purchaseUpgrade(upgrade: Upgrade): Promise<void> {
        const result = await attempt(() => core.purchaseUpgrade(storage, upgrade.id, new Date()));
        if (result?.outcome === 'purchased') {
          sound('complete');
          ui().pushToast({
            kind: 'success',
            title: t('upgrades.unlocked'),
            body: upgrade.name,
            durationMs: 4000,
          });
        }
      },
      refundUpgrade: (upgrade: Upgrade) =>
        attempt(() => core.refundUpgrade(storage, upgrade.id, new Date())),
      async resetUpgrades(): Promise<void> {
        const count = await attempt(() => core.resetUpgrades(storage, new Date()));
        if (count !== undefined) {
          ui().pushToast({ kind: 'info', title: t('upgrades.reset.done', { count }) });
        }
      },
      equipUpgrade: (slot: keyof Character['cosmetics'], upgradeId: string | null) =>
        attempt(() => core.equipUpgrade(storage, slot, upgradeId, new Date())),
      saveUpgrade: (draft: core.UpgradeDraft) =>
        attempt(() => core.saveUpgrade(storage, draft, new Date())),
      deleteUpgrade: (upgrade: Upgrade) =>
        attempt(async () => {
          await core.deleteUpgrade(storage, upgrade.id, new Date());
          return true;
        }),
      async saveQuestTemplate(name: string, quest: QuestInput): Promise<boolean> {
        const saved = await attempt(() => core.saveQuestTemplate(storage, name, quest, new Date()));
        if (saved) {
          ui().pushToast({
            kind: 'success',
            title: t('templates.saved'),
            body: saved.name,
            durationMs: 3500,
          });
        }
        return Boolean(saved);
      },
      deleteQuestTemplate: (id: string) =>
        attempt(async () => {
          await core.deleteQuestTemplate(storage, id);
          return true;
        }),

      // ── Library ──
      createBook: (input: BookInput) => attempt(() => core.createBook(storage, input, new Date())),
      updateBook: (id: string, patch: Partial<BookInput> & { status?: BookStatus }) =>
        attempt(() => core.updateBook(storage, id, patch, new Date())),
      async deleteBook(book: Book): Promise<void> {
        const done = await attempt(async () => {
          await core.deleteBook(storage, book.id);
          return true;
        });
        if (done) {
          ui().pushToast({
            kind: 'info',
            title: t('library.deleted'),
            body: book.title,
            durationMs: 3500,
          });
        }
      },
      async logReading(
        book: Book,
        input: { units: number; minutes: number | null; note: string },
      ): Promise<boolean> {
        const result = await attempt(() =>
          core.logReading(storage, { bookId: book.id, ...input }, new Date()),
        );
        if (!result) return false;
        const earned = result.xp?.transaction.amount ?? 0;
        ui().pushToast({
          kind: earned > 0 ? 'reward' : 'success',
          title: t(result.finished ? 'toast.bookFinished' : 'toast.readingLogged'),
          body: earned > 0 ? `${book.title} — +${earned} XP` : book.title,
          durationMs: 5000,
        });
        celebrate(result.xp);
        return true;
      },
      async undoReading(book: Book): Promise<void> {
        const result = await attempt(() => core.undoLastReading(storage, book.id, new Date()));
        if (result) sound('undo');
      },

      // ── Knowledge base ──
      createNote: (input: NoteInput) => attempt(() => core.createNote(storage, input, new Date())),
      updateNote: (id: string, input: NoteInput) =>
        attempt(() => core.updateNote(storage, id, input, new Date())),
      async deleteNote(note: Note): Promise<boolean> {
        const done = await attempt(async () => {
          await core.deleteNote(storage, note.id);
          return true;
        });
        if (done) {
          ui().pushToast({
            kind: 'info',
            title: t('knowledge.deleted'),
            body: note.title,
            durationMs: 3500,
          });
        }
        return Boolean(done);
      },

      // ── Journal ──
      async saveJournalEntry(
        input: { id: string | null; date: string } & core.JournalText,
        cryptoKey: CryptoKey | null,
      ): Promise<boolean> {
        const result = await attempt(() =>
          core.saveJournalEntry(storage, input, cryptoKey, new Date()),
        );
        if (!result) return false;
        if (result.xp) {
          ui().pushToast({
            kind: 'reward',
            title: t('toast.journalSaved'),
            body: `+${result.xp.transaction.amount} XP`,
            durationMs: 4000,
          });
          celebrate(result.xp);
        }
        return true;
      },
      deleteJournalEntry: (id: string) =>
        attempt(async () => {
          await core.deleteJournalEntry(storage, id);
          return true;
        }),
      /** Each returns the session key, or null when it did not work (wrong passphrase…). */
      async lockJournal(passphrase: string): Promise<CryptoKey | null> {
        return (
          (await attempt(() => core.enableJournalLock(storage, passphrase, new Date()))) ?? null
        );
      },
      async unlockJournal(passphrase: string): Promise<CryptoKey | null> {
        try {
          return await core.unlockJournal(storage, passphrase);
        } catch {
          return null;
        }
      },
      async unlockAndRemoveJournalLock(cryptoKey: CryptoKey): Promise<boolean> {
        return Boolean(
          await attempt(async () => {
            await core.disableJournalLock(storage, cryptoKey, new Date());
            return true;
          }),
        );
      },
      async changeJournalPassphrase(
        cryptoKey: CryptoKey,
        passphrase: string,
      ): Promise<CryptoKey | null> {
        return (
          (await attempt(() =>
            core.changeJournalPassphrase(storage, cryptoKey, passphrase, new Date()),
          )) ?? null
        );
      },

      // ── Calendar ──
      createEvent: (input: CalendarEventInput) =>
        attempt(() => core.createEvent(storage, input, new Date())),
      updateEvent: (id: string, input: CalendarEventInput) =>
        attempt(() => core.updateEvent(storage, id, input, new Date())),
      async deleteEvent(event: CalendarEvent, onlyDate: string | null = null): Promise<void> {
        const done = await attempt(async () => {
          if (onlyDate) await core.skipOccurrence(storage, event.id, onlyDate, new Date());
          else await core.deleteEvent(storage, event.id);
          return true;
        });
        if (done) {
          ui().pushToast({
            kind: 'info',
            title: t('calendar.deleted'),
            body: event.title,
            durationMs: 3500,
          });
        }
      },
      async addSchedule(from: string): Promise<void> {
        const added = await attempt(() =>
          core.addScheduleTemplate(storage, settings()?.language ?? 'ru', from, new Date()),
        );
        if (added !== undefined) {
          ui().pushToast({
            kind: 'success',
            title: t('calendar.schedule.added', { count: added }),
          });
        }
      },
      /** Adds events read from an .ics file, after the user has seen the preview. */
      async importEvents(events: CalendarEventInput[]): Promise<void> {
        const added = await attempt(() => core.importEvents(storage, events, new Date()));
        if (added !== undefined) {
          ui().pushToast({ kind: 'success', title: t('calendar.ics.imported', { count: added }) });
        }
      },
      async exportCalendar(timeZone: string): Promise<void> {
        const events = await storage.getAll('calendarEvents');
        downloadText(
          'system-calendar.ics',
          core.exportIcs(events, timeZone, new Date()),
          'text/calendar',
        );
      },

      // ── Projects ──
      createProject: (input: ProjectInput) =>
        attempt(() => core.createProject(storage, input, new Date())),
      updateProject: (
        id: string,
        patch: core.ProjectPatch | ((current: Project) => core.ProjectPatch),
      ) => attempt(() => core.updateProject(storage, id, patch, new Date())),
      async addStarterProjects(): Promise<void> {
        const added = await attempt(() => core.addStarterProjects(storage, new Date()));
        if (added !== undefined) {
          ui().pushToast({ kind: 'success', title: t('projects.starter.added', { count: added }) });
        }
      },
      async deleteProject(project: Project): Promise<boolean> {
        const done = await attempt(async () => {
          await core.deleteProject(storage, project.id, new Date());
          return true;
        });
        if (done) {
          ui().pushToast({
            kind: 'info',
            title: t('projects.deleted'),
            body: project.name,
            durationMs: 3500,
          });
        }
        return Boolean(done);
      },
      async releaseProject(
        project: Project,
        release: { version: string; date: string; notes: string },
      ): Promise<boolean> {
        const done = await attempt(() =>
          core.releaseProject(storage, project.id, release, new Date()),
        );
        if (done) {
          sound('complete');
          ui().pushToast({
            kind: 'success',
            title: t('projects.released'),
            body: `${project.name} ${release.version}`,
          });
        }
        return Boolean(done);
      },
      createProjectItem: (input: ProjectItemInput) =>
        attempt(() => core.createProjectItem(storage, input, new Date())),
      updateProjectItem: (
        id: string,
        patch: Partial<Omit<ProjectItemInput, 'projectId'>> & { questId?: string | null },
      ) => attempt(() => core.updateProjectItem(storage, id, patch, new Date())),
      deleteProjectItem: (item: ProjectItem) =>
        attempt(async () => {
          await core.deleteProjectItem(storage, item.id);
          return true;
        }),
      /**
       * Read-only look at a public GitHub repository. Runs only when the user asks,
       * sends nothing but the repository name, and stores a few validated fields.
       */
      async refreshRepo(project: Project): Promise<void> {
        const slug = core.repoSlug(project.repoUrl);
        if (!slug) return;
        let info: core.RepoInfo | null = null;
        try {
          const response = await fetch(`https://api.github.com/repos/${slug}`, {
            headers: { Accept: 'application/vnd.github+json' },
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
          });
          if (response.ok) info = core.readRepoInfo(await response.json(), new Date());
        } catch {
          info = null;
        }
        if (!info) {
          ui().pushToast({
            kind: 'error',
            title: t('projects.repo.failed'),
            body: t('projects.repo.failedBody'),
          });
          return;
        }
        const next = info;
        await attempt(() =>
          core.updateProject(storage, project.id, { repoInfo: next }, new Date()),
        );
      },

      createHabit: (input: HabitInput) =>
        attempt(() => core.createHabit(storage, input, new Date())),
      updateHabit: (id: string, patch: Partial<HabitInput> & { status?: HabitStatus }) =>
        attempt(() => core.updateHabit(storage, id, patch, new Date())),
      async deleteHabit(habit: Habit): Promise<void> {
        const done = await attempt(async () => {
          await core.deleteHabit(storage, habit.id);
          return true;
        });
        if (done) {
          ui().pushToast({
            kind: 'info',
            title: t('habits.deleted'),
            body: habit.title,
            durationMs: 3500,
          });
        }
      },
      async undoHabit(completionId: string): Promise<void> {
        const result = await attempt(() =>
          core.undoHabitCompletion(storage, completionId, new Date()),
        );
        if (result?.outcome === 'undone') sound('undo');
      },
      async completeHabit(habit: Habit, partial = false): Promise<void> {
        const result = await attempt(() =>
          core.completeHabit(storage, habit.id, new Date(), partial),
        );
        if (result?.outcome !== 'completed' || !result.completion) return;
        const completionId = result.completion.id;
        ui().pushToast({
          kind: 'reward',
          title: t('toast.habitDone'),
          body: `${habit.title} — +${result.xp?.transaction.amount ?? 0} XP`,
          action: {
            label: t('common.undo'),
            run: () =>
              void core.undoHabitCompletion(storage, completionId, new Date()).then(refresh),
          },
          durationMs: 5000,
        });
        celebrate(result.xp);
      },

      /** Records a finished focus session. Safe to call twice for the same run. */
      async finishFocus(input: core.FinishFocusInput): Promise<void> {
        const result = await attempt(() => core.finishFocusSession(storage, input, new Date()));
        if (result?.outcome !== 'recorded') return;
        const earned = result.xp?.transaction.amount ?? 0;
        ui().pushToast({
          kind: earned > 0 ? 'reward' : 'info',
          title: t('toast.focusDone'),
          body:
            earned > 0
              ? t('toast.focusDoneBody', { minutes: result.session.focusedMinutes, xp: earned })
              : t('toast.focusTooShort', { minutes: core.FOCUS_MIN_MINUTES }),
          durationMs: 7000,
        });
        celebrate(result.xp);
      },

      async startRecovery(input: core.StartRecoveryInput): Promise<boolean> {
        const result = await attempt(() => core.startRecovery(storage, input, new Date()));
        if (!result) return false;
        ui().pushToast({
          kind: 'success',
          title: t('recovery.started'),
          body: result.shifted > 0 ? t('recovery.shifted', { count: result.shifted }) : undefined,
        });
        return true;
      },
      endRecovery: () => attempt(() => core.endRecovery(storage, new Date())),

      createSkill: (input: SkillInput) =>
        attempt(() => core.createSkill(storage, input, new Date())),
      /** Returns 'cycle' when the change would make skills depend on each other in a loop. */
      async updateSkill(
        id: string,
        patch: Partial<SkillInput> | ((current: Skill) => Partial<SkillInput>),
      ): Promise<Skill | 'cycle' | undefined> {
        try {
          const saved = await core.updateSkill(storage, id, patch, new Date());
          await refresh();
          return saved;
        } catch (error) {
          await refresh();
          if (error instanceof core.SkillCycleError) {
            ui().pushToast({
              kind: 'error',
              title: t('skills.cycle.title'),
              body: t('skills.cycle.body'),
            });
            return 'cycle';
          }
          console.error(error);
          ui().pushToast({ kind: 'error', title: t('toast.error'), body: t('toast.errorBody') });
          return undefined;
        }
      },
      moveSkills: (positions: Record<string, { x: number; y: number }>) =>
        attempt(async () => {
          await core.moveSkills(storage, positions, new Date());
          return true;
        }),
      async deleteSkill(skill: Skill): Promise<void> {
        const done = await attempt(async () => {
          await core.deleteSkill(storage, skill.id, new Date());
          return true;
        });
        if (done) {
          ui().pushToast({
            kind: 'info',
            title: t('skills.deleted'),
            body: skill.name,
            durationMs: 3500,
          });
        }
      },
      async addStarterSkills(categories: SkillCategoryId[]): Promise<void> {
        const language = settings()?.language ?? 'ru';
        const added = await attempt(() =>
          core.addStarterSkills(storage, categories, language, new Date()),
        );
        if (added !== undefined) {
          ui().pushToast({
            kind: 'success',
            title: t('skills.starter.added', { count: added }),
            durationMs: 3500,
          });
        }
      },
      async exportSkillTree(): Promise<void> {
        const file = await attempt(() => core.exportSkillTree(storage));
        if (file) downloadJson('system-skill-tree.json', file);
      },
      /** Returns false when the file is not a skill tree. */
      async importSkillTree(raw: unknown): Promise<boolean> {
        const result = await attempt(() => core.importSkillTree(storage, raw, new Date()));
        if (!result) return false;
        ui().pushToast({
          kind: 'success',
          title: t('skills.import.done', { count: result.added }),
          body:
            result.skipped > 0 ? t('skills.import.skipped', { count: result.skipped }) : undefined,
        });
        return true;
      },

      /** Downloads a full backup file. */
      async exportData(): Promise<void> {
        const now = new Date();
        const snapshot = await attempt(() => core.exportSnapshot(storage, now));
        if (!snapshot) return;
        downloadJson(backupFilename(now), snapshot);
        markBackupSaved(now);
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
