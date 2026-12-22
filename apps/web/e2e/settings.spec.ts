import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createQuest, startFresh, watchConsole } from './helpers';

test('theme, language and motion settings persist after a restart', async ({ page }) => {
  await startFresh(page);
  await page.goto('/#/settings');

  await page.getByRole('radio', { name: 'Matrix Green' }).click();
  await page.getByLabel('Язык').selectOption('en');
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await page.getByLabel('Animation', { exact: true }).selectOption('off');
  // Applied to the document only after the setting is committed.
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'matrix-green');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();

  await page.getByLabel('Language').selectOption('uz');
  await expect(page.getByRole('heading', { name: 'Sozlamalar', level: 1 })).toBeVisible();
});

test('a custom XP formula changes level requirements', async ({ page }) => {
  await startFresh(page);
  await page.goto('/#/settings');
  await page.getByLabel('База').fill('100');
  await page.getByLabel('Степень').fill('1');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Настройки сохранены' })).toBeVisible();

  await createQuest(page, { title: 'Быстрый уровень', xp: 100 });
  await page.getByRole('button', { name: /^Завершить/ }).click();
  await expect(page.getByTestId('level-up')).toContainText('Уровень 1 → 2');
});

test('backup → wipe → restore brings everything back', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await createQuest(page, { title: 'Квест из резервной копии', xp: 120 });
  await page.getByRole('button', { name: /^Завершить/ }).click();
  await expect(page.getByTestId('toast').first()).toBeVisible();

  await page.goto('/#/settings');
  await expect(page.getByTestId('last-backup')).toContainText('ещё не сохранялась');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Сохранить резервную копию' }).click();
  await expect(page.getByTestId('last-backup')).toContainText('Последняя копия с этого устройства');
  const backupPath = await (await download).path();
  const backup = JSON.parse(readFileSync(backupPath, 'utf8'));
  expect(backup.format).toBe('system-personal-evolution');
  expect(backup.tables.quests).toHaveLength(1);

  // Wipe: back to an empty profile and the first-run flow.
  await page.getByRole('button', { name: 'Удалить все данные' }).click();
  const wipe = page.getByRole('dialog');
  await expect(wipe.getByRole('button', { name: 'Удалить всё' })).toBeDisabled();
  await wipe.getByRole('checkbox').check();
  await wipe.getByRole('button', { name: 'Удалить всё' }).click();
  await page.getByRole('button', { name: 'Пропустить настройку' }).click();
  await expect(page.getByTestId('xp-into-level')).toHaveText('0');

  // Restore, with a preview and an automatic safety copy of the current data.
  await page.goto('/#/settings');
  await page.getByTestId('import-file').setInputFiles(backupPath);
  const confirm = page.getByRole('dialog');
  await expect(confirm).toContainText('Заменить текущие данные?');
  const safetyCopy = page.waitForEvent('download');
  await confirm.getByRole('button', { name: 'Заменить данные' }).click();
  expect((await safetyCopy).suggestedFilename()).toMatch(/^before-restore-/);

  await page.goto('/#/');
  await expect(page.getByTestId('xp-into-level')).toHaveText('120');
  expect(problems).toEqual([]);
});

test('a damaged backup is rejected and changes nothing', async ({ page }) => {
  await startFresh(page);
  await page.goto('/#/settings');
  await page.getByTestId('import-file').setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"format":"something-else"}'),
  });
  await expect(page.getByRole('alert')).toHaveText('Это не файл резервной копии SYSTEM.');
});

test('profile edits and classes are saved', async ({ page }) => {
  await startFresh(page);
  await page.goto('/#/profile');
  await page.getByLabel('Имя').fill('Bahrom');
  await page.getByLabel('Титул').fill('Future ML Engineer');
  await page.getByRole('button', { name: 'Сохранить профиль' }).click();
  await page.getByRole('button', { name: 'ML Engineer', exact: true }).click();
  await page.getByPlaceholder('Свой класс').fill('Robotics');
  await page.getByRole('button', { name: 'Добавить' }).click();
  await expect(page.getByRole('button', { name: /^Robotics/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.reload();
  await page.goto('/#/');
  await expect(page.getByTestId('player-name')).toHaveText('Bahrom');
  await expect(page.getByText('Future ML Engineer · ML Engineer · Уровень 1')).toBeVisible();
});

test('weeks without a backup leave one reminder, and saving a copy stops it', async ({ page }) => {
  test.setTimeout(90_000);
  await page.clock.install({ time: new Date('2026-03-02T09:00:00+05:00') });
  await startFresh(page);
  await createQuest(page, { title: 'Первый квест', xp: 80 });
  await page.getByRole('button', { name: /^Завершить/ }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'QUEST COMPLETED' })).toBeVisible();

  // The same day: nothing but the achievement.
  await page.reload();
  await page.goto('/#/notifications');
  await expect(page.getByTestId('notification')).toHaveCount(1);

  // Eight days later the app reminds once — not on every launch. (The two jumps of this
  // test stay under 2^31 ms in total: Playwright's fake clock stalls beyond that.)
  await page.clock.fastForward(8 * 24 * 60 * 60 * 1000);
  await page.reload();
  const reminder = page
    .getByTestId('notification')
    .filter({ hasText: 'Пора сохранить резервную копию' });
  await expect(reminder).toHaveCount(1);
  await page.reload();
  await expect(reminder).toHaveCount(1);

  // The reminder leads to the backup button; a saved copy resets the clock.
  await reminder.getByRole('link').click();
  await expect(page.getByRole('heading', { name: 'Настройки', level: 1 })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Сохранить резервную копию' }).click();
  await download;
  await page.clock.fastForward(15 * 24 * 60 * 60 * 1000);
  await page.reload();
  await expect(page.locator('#main')).toBeVisible({ timeout: 20_000 });
  await page.goto('/#/notifications');
  // Two weeks after the copy and after the last reminder: a second one, and only one.
  await expect(reminder).toHaveCount(2);
});
