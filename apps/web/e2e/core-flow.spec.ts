import { expect, test } from '@playwright/test';
import { createQuest, fillQuest, startFresh, watchConsole } from './helpers';

test.describe('first run', () => {
  test('boots, walks through onboarding and creates the profile', async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto('/');
    await expect(page.getByTestId('boot')).toContainText('SYSTEM INITIALIZING');
    await expect(page.getByTestId('onboarding')).toBeVisible({ timeout: 10_000 });

    await page.getByLabel('Имя').fill('Bahrom');
    await page.getByRole('button', { name: 'Далее' }).click();
    await page.getByRole('button', { name: 'Developer', exact: true }).click();
    await page.getByRole('button', { name: 'Далее' }).click();
    await page.getByRole('radio', { name: 'Shadow Purple' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'shadow-purple');
    await page.getByRole('button', { name: 'Далее' }).click();
    await expect(page.getByRole('heading', { name: 'SYSTEM READY' })).toBeVisible();
    await page.getByRole('button', { name: 'Перейти на главную' }).click();

    await expect(page.getByTestId('player-name')).toHaveText('Bahrom');
    await expect(page.getByText('Developer · Уровень 1')).toBeVisible();

    // Nothing is lost on restart, and onboarding does not come back.
    await page.reload();
    await expect(page.getByTestId('player-name')).toHaveText('Bahrom');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'shadow-purple');
    expect(problems).toEqual([]);
  });

  test('onboarding can be skipped entirely', async ({ page }) => {
    await startFresh(page);
    await expect(page.getByTestId('player-name')).toHaveText('Игрок');
  });

  test('offers to create the first quest right after setup', async ({ page }) => {
    await page.goto('/');
    for (let step = 0; step < 3; step += 1) {
      await page.getByRole('button', { name: 'Далее' }).click();
    }
    await page.getByRole('button', { name: 'Создать первый квест' }).click();
    await fillQuest(page, { title: 'Первый квест' });
    await expect(page.getByTestId('available-quests')).toContainText('Первый квест');
  });
});

test.describe('quests and XP', () => {
  test('creating, completing and undoing a quest keeps XP exact', async ({ page }) => {
    const problems = watchConsole(page);
    await startFresh(page);
    await createQuest(page, { title: 'Прочитать главу', xp: 80, attribute: 'knowledge' });

    const card = page.getByTestId('quest-card').filter({ hasText: 'Прочитать главу' });
    await card.getByRole('button', { name: /^Завершить/ }).click();
    await expect(page.getByTestId('toast').filter({ hasText: 'QUEST COMPLETED' })).toContainText(
      '+80 XP',
    );

    await page.goto('/#/');
    await expect(page.getByTestId('xp-into-level')).toHaveText('80');

    // Completed quests cannot be completed twice: the only action left is undo.
    const done = page.getByTestId('quest-card').filter({ hasText: 'Прочитать главу' });
    await expect(done).toHaveAttribute('data-done', 'true');
    await expect(done.getByRole('button', { name: /^Завершить/ })).toHaveCount(0);

    await done.getByRole('button', { name: /^Отменить завершение/ }).click();
    await expect(page.getByTestId('xp-into-level')).toHaveText('0');
    // The quest's own credits are taken back; the 10 for the "First Quest" achievement stay.
    await expect(page.getByTestId('credits')).toHaveText('10');
    expect(problems).toEqual([]);
  });

  test('a large reward raises the level and shows LEVEL UP', async ({ page }) => {
    await startFresh(page);
    await createQuest(page, { title: 'Пробный SAT', difficulty: 'legendary', xp: 1200 });
    await page.getByRole('button', { name: /^Завершить/ }).click();

    const overlay = page.getByTestId('level-up');
    await expect(overlay).toContainText('LEVEL UP');
    await expect(overlay).toContainText('Уровень 1 → 2');
    await expect(overlay).toContainText('+1 очко навыков');
    await overlay.getByRole('button', { name: 'Продолжить' }).click();
    await expect(overlay).toBeHidden();

    await page.goto('/#/');
    await expect(page.getByText('Уровень 2').first()).toBeVisible();
    await expect(page.getByTestId('xp-into-level')).toHaveText('200');
  });

  test('progress survives a restart', async ({ page }) => {
    await startFresh(page);
    await createQuest(page, { title: 'Написать тесты', xp: 150 });
    await page.getByRole('button', { name: /^Завершить/ }).click();
    await expect(page.getByTestId('toast').first()).toBeVisible();

    await page.reload();
    await page.goto('/#/');
    await expect(page.getByTestId('xp-into-level')).toHaveText('150');
    await page.goto('/#/quests');
    await page.getByLabel('Какие квесты показывать').selectOption('completed');
    await expect(page.getByTestId('quest-card')).toContainText('Написать тесты');
  });

  test('a daily quest is rewarded once per day and stays on the list', async ({ page }) => {
    await startFresh(page);
    await createQuest(page, { title: 'Английский 20 минут', recurrence: 'daily', xp: 30 });
    const card = page.getByTestId('quest-card').filter({ hasText: 'Английский 20 минут' });
    await card.getByRole('button', { name: /^Завершить/ }).click();
    await expect(card).toHaveAttribute('data-done', 'true');

    await page.goto('/#/');
    await expect(page.getByTestId('xp-into-level')).toHaveText('30');
    await expect(page.getByTestId('quest-card')).toContainText('Английский 20 минут');
  });

  test('quests can be edited, searched and deleted', async ({ page }) => {
    await startFresh(page);
    await createQuest(page, { title: 'Черновое название' });
    await createQuest(page, { title: 'Каратэ: ката' });

    await page.getByRole('button', { name: 'Редактировать «Черновое название»' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Название').fill('IELTS Writing: эссе');
    await dialog.getByRole('button', { name: 'Сохранить' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('quest-card').filter({ hasText: 'IELTS Writing' })).toBeVisible();

    await page.getByPlaceholder('Поиск по названию').fill('ката');
    await expect(page.getByTestId('quest-card')).toHaveCount(1);
    await page.getByPlaceholder('Поиск по названию').fill('');

    await page.getByRole('button', { name: 'Удалить «Каратэ: ката»' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Удалить' }).click();
    await expect(page.getByTestId('quest-card')).toHaveCount(1);
  });

  test('the quest form refuses an empty title', async ({ page }) => {
    await startFresh(page);
    await page.goto('/#/quests');
    await page.getByRole('button', { name: 'Новый квест' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Создать квест' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Введите название квеста.');
    await expect(dialog).toBeVisible();
  });
});
