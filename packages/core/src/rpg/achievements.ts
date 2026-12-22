/**
 * Achievement Engine. Achievements are computed from what has actually been done — the
 * ledgers and records — so they cannot be edited in or bought. Totals are cumulative:
 * there are no streaks to break, and an earned achievement is never taken away.
 */
import { PLAYER_ID, type AchievementUnlock, type Language } from '../model';
import type { StorageAdapter, StorageTx } from '../ports';
import { awardCredits } from '../progression/ledger';
import { rankForLevel } from '../progression/ranks';
import { levelProgress } from '../progression/xp';
import { buildBookViews } from '../library/service';
import { formulaFromSettings, getSettings } from '../settings';
import { campaignProgress } from '../campaigns/service';
import { buildSkillViews } from '../skills/progress';
import { dayKey } from '../time';
import { addNotification } from './notifications';

type Text = readonly [en: string, ru: string, uz: string];
const pick = (text: Text, language: Language): string =>
  text[language === 'en' ? 0 : language === 'ru' ? 1 : 2];

/** Numbers every achievement is measured against. */
export interface AchievementStats {
  level: number;
  rankIndex: number;
  questsCompleted: number;
  habitMarks: number;
  focusMinutes: number;
  materialsFinished: number;
  notes: number;
  journalEntries: number;
  goalsAchieved: number;
  stagesPassed: number;
  campaignsCompleted: number;
  bestSkillLevel: number;
  activeDays: number;
  bossesDefeated: number;
  challengesCompleted: number;
  projectReleases: number;
}

const RANK_ORDER = ['E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];

export async function achievementStats(tx: StorageTx): Promise<AchievementStats> {
  const settings = await getSettings(tx);
  const character = await tx.get('characters', PLAYER_ID);
  const ledger = await tx.getAll('xpTransactions');
  const quests = await tx.getAll('quests');
  const level = levelProgress(character?.totalXp ?? 0, formulaFromSettings(settings)).level;
  const campaigns = await tx.getAll('campaigns');
  return {
    level,
    rankIndex: RANK_ORDER.indexOf(rankForLevel(level).id),
    questsCompleted: (await tx.getAll('questCompletions')).filter((item) => item.undoneAt === null)
      .length,
    habitMarks: (await tx.getAll('habitCompletions')).filter((item) => item.undoneAt === null)
      .length,
    focusMinutes: (await tx.getAll('focusSessions')).reduce(
      (sum, item) => sum + item.focusedMinutes,
      0,
    ),
    materialsFinished: buildBookViews(
      await tx.getAll('books'),
      await tx.getAll('readingSessions'),
    ).filter((view) => view.finished).length,
    notes: (await tx.getAll('notes')).length,
    journalEntries: (await tx.getAll('journalEntries')).length,
    goalsAchieved: (await tx.getAll('goals')).filter((goal) => goal.status === 'achieved').length,
    stagesPassed: campaigns.reduce(
      (sum, campaign) => sum + campaignProgress(campaign, quests).done,
      0,
    ),
    campaignsCompleted: campaigns.filter((campaign) => campaign.status === 'completed').length,
    bestSkillLevel: Math.max(
      0,
      ...buildSkillViews(await tx.getAll('skills'), ledger).map((view) => view.progress.level),
    ),
    activeDays: new Set(
      ledger
        .filter((entry) => entry.amount > 0)
        .map((entry) => dayKey(new Date(entry.createdAt), settings.timeZone)),
    ).size,
    bossesDefeated: (await tx.getAll('bosses')).filter((boss) => boss.defeatedAt !== null).length,
    challengesCompleted: (await tx.getAll('challenges')).filter((item) => item.completedAt !== null)
      .length,
    projectReleases: (await tx.getAll('projects')).reduce(
      (sum, project) => sum + project.releases.length,
      0,
    ),
  };
}

export interface AchievementDef {
  id: string;
  stat: keyof AchievementStats;
  target: number;
  /** System Credits given once when it is earned. */
  credits: number;
  name: Text;
  /** `{n}` is replaced by the target. */
  description: Text;
}

const tiers = (
  key: string,
  stat: keyof AchievementStats,
  steps: readonly (readonly [target: number, credits: number, name: Text])[],
  description: Text,
): AchievementDef[] =>
  steps.map(([target, credits, name]) => ({
    id: `${key}-${target}`,
    stat,
    target,
    credits,
    name,
    description,
  }));

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  ...tiers(
    'quests',
    'questsCompleted',
    [
      [1, 10, ['First Quest', 'Первый квест', 'Birinchi kvest']],
      [10, 25, ['Getting Going', 'Разгон', 'Tezlanish']],
      [50, 60, ['Quest Hunter', 'Охотник за квестами', 'Kvest ovchisi']],
      [200, 150, ['Tireless', 'Неутомимый', 'Tinim bilmas']],
    ],
    ['Complete {n} quests.', 'Выполнить квестов: {n}.', 'Bajarilgan kvestlar: {n}.'],
  ),
  ...tiers(
    'level',
    'level',
    [
      [5, 30, ['Awakening', 'Пробуждение', 'Uygʻonish']],
      [10, 60, ['Rank D Reached', 'Порог ранга D', 'D rank ostonasi']],
      [20, 120, ['Rising', 'Восхождение', 'Yuksalish']],
      [40, 300, ['High Ground', 'Высота', 'Balandlik']],
    ],
    ['Reach level {n}.', 'Достичь уровня {n}.', '{n}-darajaga yetish.'],
  ),
  ...tiers(
    'habits',
    'habitMarks',
    [
      [10, 15, ['Small Steps', 'Маленькие шаги', 'Kichik qadamlar']],
      [50, 40, ['Rhythm', 'Ритм', 'Ritm']],
      [200, 120, ['Second Nature', 'Вторая натура', 'Ikkinchi tabiat']],
    ],
    [
      'Mark habits {n} times in total.',
      'Отметить привычки в сумме {n} раз.',
      'Odatlarni jami {n} marta belgilash.',
    ],
  ),
  ...tiers(
    'focus',
    'focusMinutes',
    [
      [60, 15, ['First Hour', 'Первый час', 'Birinchi soat']],
      [600, 50, ['Ten Hours Deep', 'Десять часов глубины', 'Oʻn soat chuqurlik']],
      [3000, 150, ['Fifty Hours', 'Пятьдесят часов', 'Ellik soat']],
    ],
    [
      'Spend {n} minutes in focus sessions.',
      'Провести в сессиях фокуса {n} минут.',
      'Fokus sessiyalarida {n} daqiqa oʻtkazish.',
    ],
  ),
  ...tiers(
    'materials',
    'materialsFinished',
    [
      [1, 30, ['Last Page', 'Последняя страница', 'Soʻnggi sahifa']],
      [5, 100, ['Shelf', 'Полка', 'Javon']],
    ],
    [
      'Finish {n} study materials.',
      'Пройти учебных материалов: {n}.',
      'Oʻtilgan oʻquv materiallari: {n}.',
    ],
  ),
  ...tiers(
    'notes',
    'notes',
    [[10, 25, ['Second Brain', 'Второй мозг', 'Ikkinchi miya']]],
    [
      'Keep {n} notes in the knowledge base.',
      'Вести в базе знаний заметок: {n}.',
      'Bilimlar bazasidagi eslatmalar: {n}.',
    ],
  ),
  ...tiers(
    'journal',
    'journalEntries',
    [
      [7, 20, ['Looking Back', 'Взгляд назад', 'Ortga nazar']],
      [30, 60, ['Chronicle', 'Летопись', 'Solnoma']],
    ],
    [
      'Write {n} journal entries.',
      'Сделать записей в дневнике: {n}.',
      'Kundalikdagi yozuvlar: {n}.',
    ],
  ),
  ...tiers(
    'goals',
    'goalsAchieved',
    [
      [1, 40, ['Target Hit', 'Цель взята', 'Maqsadga yetildi']],
      [5, 120, ['Finisher', 'Доводящий до конца', 'Oxiriga yetkazuvchi']],
    ],
    ['Achieve {n} goals.', 'Достичь целей: {n}.', 'Erishilgan maqsadlar: {n}.'],
  ),
  ...tiers(
    'stages',
    'stagesPassed',
    [
      [1, 20, ['Stage Clear', 'Этап пройден', 'Bosqich oʻtildi']],
      [10, 100, ['Long Road', 'Долгая дорога', 'Uzoq yoʻl']],
    ],
    [
      'Pass {n} campaign stages.',
      'Пройти этапов кампаний: {n}.',
      'Oʻtilgan kampaniya bosqichlari: {n}.',
    ],
  ),
  ...tiers(
    'campaigns',
    'campaignsCompleted',
    [[1, 200, ['Campaign Complete', 'Кампания завершена', 'Kampaniya yakunlandi']]],
    ['Complete {n} campaign.', 'Завершить кампаний: {n}.', 'Yakunlangan kampaniyalar: {n}.'],
  ),
  ...tiers(
    'skill',
    'bestSkillLevel',
    [
      [3, 25, ['Apprentice', 'Подмастерье', 'Shogird']],
      [10, 120, ['Craft', 'Ремесло', 'Hunar']],
    ],
    [
      'Raise any skill to level {n}.',
      'Поднять любой навык до уровня {n}.',
      'Istalgan koʻnikmani {n}-darajaga koʻtarish.',
    ],
  ),
  ...tiers(
    'days',
    'activeDays',
    [
      [7, 20, ['Seven Days', 'Семь дней', 'Yetti kun']],
      [30, 80, ['Thirty Days', 'Тридцать дней', 'Oʻttiz kun']],
      [100, 250, ['Hundred Days', 'Сто дней', 'Yuz kun']],
    ],
    [
      'Earn XP on {n} different days (they need not be in a row).',
      'Заработать опыт в {n} разных дней (не обязательно подряд).',
      '{n} ta turli kunda tajriba olish (ketma-ket boʻlishi shart emas).',
    ],
  ),
  ...tiers(
    'bosses',
    'bossesDefeated',
    [[1, 100, ['Boss Down', 'Босс повержен', 'Boss yengildi']]],
    ['Defeat {n} boss.', 'Победить боссов: {n}.', 'Yengilgan bosslar: {n}.'],
  ),
  ...tiers(
    'challenges',
    'challengesCompleted',
    [[3, 60, ['Challenger', 'Испытатель', 'Sinovchi']]],
    ['Complete {n} challenges.', 'Пройти испытаний: {n}.', 'Oʻtilgan sinovlar: {n}.'],
  ),
  ...tiers(
    'releases',
    'projectReleases',
    [[1, 60, ['Shipped', 'Выпущено', 'Chiqarildi']]],
    [
      'Record {n} project release.',
      'Записать релизов проектов: {n}.',
      'Yozilgan loyiha relizlari: {n}.',
    ],
  ),
];

export interface AchievementView {
  def: AchievementDef;
  name: string;
  description: string;
  current: number;
  fraction: number;
  unlockedAt: string | null;
}

export function buildAchievementViews(
  stats: AchievementStats,
  unlocks: readonly AchievementUnlock[],
  language: Language,
): AchievementView[] {
  const unlocked = new Map(unlocks.map((unlock) => [unlock.id, unlock.unlockedAt]));
  return ACHIEVEMENTS.map((def) => {
    const current = Math.min(def.target, stats[def.stat]);
    return {
      def,
      name: pick(def.name, language),
      description: pick(def.description, language).replace('{n}', String(def.target)),
      current,
      fraction: current / def.target,
      unlockedAt: unlocked.get(def.id) ?? null,
    };
  });
}

/**
 * Checks every achievement against the current data and records the ones just earned,
 * with their credits and a notification. Safe to call as often as you like.
 */
export async function evaluateAchievements(
  storage: StorageAdapter,
  now: Date,
): Promise<AchievementDef[]> {
  return storage.transaction(async (tx) => {
    const stats = await achievementStats(tx);
    const settings = await getSettings(tx);
    const earned: AchievementDef[] = [];
    for (const def of ACHIEVEMENTS) {
      if (stats[def.stat] < def.target || (await tx.get('achievementUnlocks', def.id))) continue;
      await tx.put('achievementUnlocks', { id: def.id, unlockedAt: now.toISOString() });
      if (def.credits > 0) {
        await awardCredits(tx, {
          amount: def.credits,
          sourceKind: 'achievement',
          sourceId: def.id,
          idempotencyKey: `achievement:${def.id}`,
          note: pick(def.name, settings.language),
          now,
        });
      }
      await addNotification(
        tx,
        {
          kind: 'achievement',
          title: pick(def.name, settings.language),
          body: pick(def.description, settings.language).replace('{n}', String(def.target)),
          link: '/achievements',
        },
        now,
      );
      earned.push(def);
    }
    return earned;
  });
}
