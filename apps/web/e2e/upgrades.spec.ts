import { expect, test, type Page } from '@playwright/test';
import { createQuest, fillQuest, startFresh, watchConsole } from './helpers';

/** Completes a 5 000 XP quest: the first one takes the player to level 3 (2 points). */
async function earnLevels(page: Page, title: string): Promise<void> {
  await createQuest(page, { title, difficulty: 'legendary', xp: 5000 });
  await page.getByRole('button', { name: `Завершить «${title}»` }).click();
  const overlay = page.getByTestId('level-up');
  await overlay.getByRole('button', { name: 'Продолжить' }).click();
  await expect(overlay).toBeHidden();
}

test('skill points: unlock, wear, refund, reset — and XP is never touched', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await page.goto('/#/upgrades');
  await expect(page.getByTestId('points-available')).toHaveText('0');
  // With no points nothing can be unlocked.
  await expect(page.getByRole('button', { name: /Открыть «Первый шаг»/ })).toBeDisabled();

  await earnLevels(page, 'Большой проект');
  await page.goto('/#/');
  await page.getByTestId('skill-points-link').click();
  await expect(page.getByTestId('points-available')).toHaveText('2');
  await expect(page.getByTestId('points-summary')).toHaveText('Заработано: 2 · потрачено: 0');

  // A title: unlock and wear.
  await page.getByRole('button', { name: /Открыть «Первый шаг» за 1 очко/ }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Улучшение открыто' })).toBeVisible();
  await expect(page.getByTestId('points-available')).toHaveText('1');
  await page.getByRole('button', { name: 'Надеть «Первый шаг»' }).click();
  await expect(page.getByTestId('upgrade-card').filter({ hasText: 'Первый шаг' })).toContainText(
    'надето',
  );

  // One point left: a two-point frame stays locked, an emblem does not.
  await expect(page.getByRole('button', { name: /Открыть «Гексагональная рамка»/ })).toBeDisabled();
  await page.getByRole('button', { name: /Открыть «Эмблема «Комета»»/ }).click();
  await expect(page.getByTestId('points-available')).toHaveText('0');

  // The profile wears the title and shows the emblem; XP is exactly what the quest gave.
  await page.goto('/#/profile');
  await expect(page.getByTestId('worn-cosmetics')).toContainText('Первый шаг');
  await expect(page.getByTestId('collection')).toContainText('Эмблема «Комета»');
  await expect(page.locator('#main')).toContainText('5 000');

  // Everything survives a restart.
  await page.reload();
  await expect(page.getByTestId('worn-cosmetics')).toContainText('Первый шаг');

  // History lists the levels and the purchases.
  await page.goto('/#/upgrades');
  const history = page.getByTestId('points-history');
  await expect(history).toContainText('Достигнут уровень 3');
  await expect(history).toContainText('Открыто: Первый шаг');

  // Refund one, then reset the rest.
  await page.getByRole('button', { name: 'Вернуть очки за «Первый шаг»' }).click();
  await expect(page.getByTestId('points-available')).toHaveText('1');
  await expect(history).toContainText('Возвращено: Первый шаг');
  await page.getByRole('button', { name: 'Сбросить распределение' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Вернётся 1 очко.');
  await dialog.getByRole('button', { name: 'Вернуть очки' }).click();
  await expect(page.getByTestId('points-available')).toHaveText('2');
  await expect(
    page.getByTestId('upgrade-card').filter({ has: page.getByText('Открыто') }),
  ).toHaveCount(0);

  await page.goto('/#/profile');
  await expect(page.getByTestId('worn-cosmetics')).toHaveCount(0);
  await expect(page.locator('#main')).toContainText('5 000');
  expect(problems).toEqual([]);
});

test('skill points: frame, XP bar look, specialization and the upgrade editor', async ({
  page,
}) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await earnLevels(page, 'Первый большой проект');
  await earnLevels(page, 'Второй большой проект');
  // Two quests of 5 000 XP: level 4, three points.
  await page.goto('/#/upgrades');
  await expect(page.getByTestId('points-available')).toHaveText('3');

  await page.getByRole('button', { name: /Открыть «Шкала «Плазма»»/ }).click();
  await page.getByRole('button', { name: 'Надеть «Шкала «Плазма»»' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-xp-accent', 'plasma');
  await page.getByRole('button', { name: 'Снять «Шкала «Плазма»»' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-xp-accent', 'plasma');

  // The editor: a custom title with its own price; a built-in keeps what it does.
  await page.getByRole('button', { name: 'Редактор улучшений' }).click();
  await page.getByRole('button', { name: 'Своё улучшение' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog).toContainText('Нужны название и цена');
  await dialog.getByLabel('Название').fill('Мечтатель о Цинхуа');
  await dialog.getByLabel('Цена в очках').fill('1');
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog).toBeHidden();
  const custom = page.getByTestId('upgrade-card').filter({ hasText: 'Мечтатель о Цинхуа' });
  await expect(custom).toContainText('своё');
  await page.getByRole('button', { name: /Открыть «Мечтатель о Цинхуа» за 1 очко/ }).click();
  await expect(page.getByTestId('points-available')).toHaveText('0');

  // Deleting a custom upgrade gives its point back.
  await page.getByRole('button', { name: 'Удалить «Мечтатель о Цинхуа»' }).click();
  await expect(custom).toHaveCount(0);
  await expect(page.getByTestId('points-available')).toHaveText('1');

  await page.getByRole('button', { name: 'Изменить «Эмблема «Лотос»»' }).click();
  await expect(dialog.getByLabel('Тип')).toHaveCount(0);
  await dialog.getByLabel('Цена в очках').fill('5');
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(
    page.getByRole('button', { name: /Открыть «Эмблема «Лотос»» за 5 очков/ }),
  ).toBeDisabled();
  expect(problems).toEqual([]);
});

test('skill points: quest templates and the extra skill-tree views', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await page.goto('/#/skills');
  await page.getByRole('button', { name: 'Стартовый набор' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить навыки' }).click();
  await expect(page.getByTestId('skill-map')).toBeVisible();
  // Locked views are not offered.
  await expect(page.getByRole('button', { name: 'Тепловая карта' })).toHaveCount(0);
  await expect(page.getByTestId('branch-summary')).toHaveCount(0);

  await earnLevels(page, 'Первый большой проект');
  await earnLevels(page, 'Второй большой проект');
  await earnLevels(page, 'Третий большой проект');
  await page.goto('/#/upgrades');
  // Three quests: 15 000 XP, level 5, four points.
  await expect(page.getByTestId('points-available')).toHaveText('4');
  await page.getByRole('button', { name: /Открыть «Шаблоны квестов ×3»/ }).click();
  await page.getByRole('button', { name: /Открыть «Сводка по веткам»/ }).click();
  await expect(page.getByTestId('points-available')).toHaveText('0');
  // The heat map costs three points; that is more than is left.
  await expect(
    page.getByRole('button', { name: /Открыть «Тепловая карта навыков»/ }),
  ).toBeDisabled();

  // Save a quest form as a template and start a new quest from it.
  await page.goto('/#/quests');
  await page.getByRole('button', { name: 'Новый квест' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Название').fill('Пробный вариант SAT');
  await dialog.getByLabel('XP', { exact: true }).fill('150');
  await expect(dialog).toContainText('Шаблонов: 0 из 3');
  await dialog.getByRole('button', { name: 'Сохранить как шаблон' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Шаблон сохранён' })).toBeVisible();
  await expect(dialog).toContainText('Шаблонов: 1 из 3');
  await dialog.getByRole('button', { name: 'Отмена' }).click();

  await page.getByRole('button', { name: 'Шаблоны' }).click();
  await page
    .getByRole('button', { name: 'Создать квест из шаблона «Пробный вариант SAT»' })
    .click();
  await expect(dialog.getByLabel('Название')).toHaveValue('Пробный вариант SAT');
  await expect(dialog.getByLabel('XP', { exact: true })).toHaveValue('150');
  await fillQuest(page, { title: 'Пробный вариант SAT №2' });
  await expect(
    page.getByTestId('quest-card').filter({ hasText: 'Пробный вариант SAT №2' }),
  ).toContainText('150');

  // The unlocked tree view is there; the one that was not bought is not.
  await page.goto('/#/skills');
  await expect(page.getByTestId('branch-summary')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Тепловая карта' })).toHaveCount(0);

  // Swap the summary for the heat map: return the points and spend them again.
  await page.goto('/#/upgrades');
  await page.getByRole('button', { name: 'Вернуть очки за «Сводка по веткам»' }).click();
  await page.getByRole('button', { name: 'Вернуть очки за «Шаблоны квестов ×3»' }).click();
  await page.getByRole('button', { name: /Открыть «Тепловая карта навыков»/ }).click();
  await page.goto('/#/skills');
  await expect(page.getByTestId('branch-summary')).toHaveCount(0);
  await page.getByRole('button', { name: 'Тепловая карта' }).click();
  await expect(page.locator('[data-testid="skill-node"][data-heat]').first()).toBeVisible();
  // The template saved earlier is still there, though no new place is free.
  await page.goto('/#/quests');
  await page.getByRole('button', { name: 'Шаблоны' }).click();
  await expect(page.getByTestId('template-list').getByRole('listitem')).toHaveCount(1);
  expect(problems).toEqual([]);
});
