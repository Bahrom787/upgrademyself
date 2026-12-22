import { expect, type Page } from '@playwright/test';

/** Fails the test on any console error or uncaught exception. */
export function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  return problems;
}

/** Opens the app with a clean database and skips onboarding. */
export async function startFresh(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Пропустить настройку' }).click();
  await expect(page.getByTestId('player-name')).toBeVisible();
}

export interface QuestDraft {
  title: string;
  difficulty?: 'easy' | 'normal' | 'hard' | 'expert' | 'legendary';
  xp?: number;
  recurrence?: 'none' | 'daily' | 'weekly' | 'monthly';
  attribute?: string;
}

/** Fills and submits the quest window, which must already be open. */
export async function fillQuest(page: Page, draft: QuestDraft): Promise<void> {
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Название').fill(draft.title);
  if (draft.difficulty) await dialog.getByLabel('Сложность').selectOption(draft.difficulty);
  if (draft.recurrence) await dialog.getByLabel('Повторение').selectOption(draft.recurrence);
  if (draft.attribute) await dialog.getByLabel('Характеристика').selectOption(draft.attribute);
  if (draft.xp !== undefined) await dialog.getByLabel('XP', { exact: true }).fill(String(draft.xp));
  await dialog.getByRole('button', { name: 'Создать квест' }).click();
  await expect(dialog).toBeHidden();
}

export async function createQuest(page: Page, draft: QuestDraft): Promise<void> {
  await page.goto('/#/quests');
  await page.getByRole('button', { name: 'Новый квест' }).first().click();
  await fillQuest(page, draft);
  await expect(page.getByTestId('quest-card').filter({ hasText: draft.title })).toBeVisible();
}

/** The page must never scroll sideways. On failure, names the elements that stick out. */
export async function expectNoHorizontalOverflow(page: Page, label = ''): Promise<void> {
  const report = await page.evaluate(() => {
    const root = document.documentElement;
    const overflow = root.scrollWidth - root.clientWidth;
    if (overflow <= 0) return null;
    const culprits = [...document.querySelectorAll('body *')]
      .filter((node) => node.getBoundingClientRect().right > root.clientWidth + 0.5)
      .slice(0, 5)
      .map((node) => `${node.tagName.toLowerCase()}.${String(node.className).slice(0, 80)}`);
    return `${overflow}px: ${culprits.join(' | ')}`;
  });
  expect(report, `horizontal overflow ${label}`).toBeNull();
}
