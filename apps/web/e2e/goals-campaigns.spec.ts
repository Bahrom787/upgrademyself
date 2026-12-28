import { expect, test, type Page } from '@playwright/test';
import { fillQuest, startFresh, watchConsole } from './helpers';

async function createRoadToChina(page: Page): Promise<void> {
  await page.goto('/#/campaigns');
  await page.getByRole('button', { name: 'Выбрать кампанию' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /ROAD TO CHINA/ })
    .click();
  await expect(page.getByRole('heading', { name: 'ROAD TO CHINA', level: 1 })).toBeVisible();
}

test('goals: starter set, milestones, a linked quest, achieve and reopen', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await page.goto('/#/goals');
  await expect(page.locator('#main')).toContainText('Целей пока нет');

  await page.getByRole('button', { name: /Цели из ТЗ/ }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Добавлено 10 целей' })).toBeVisible();
  await expect(page.getByTestId('goal-card')).toHaveCount(10);
  // Adding again does not duplicate.
  await page.getByRole('button', { name: /Цели из ТЗ/ }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Добавлено 0 целей' })).toBeVisible();
  await expect(page.getByTestId('goal-card')).toHaveCount(10);

  // A new goal with a milestone, as a step toward a starter goal.
  await page.getByRole('button', { name: 'Новая цель' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Цель', { exact: true }).fill('1500 на пробном SAT');
  await dialog.getByLabel('Как понять, что цель достигнута').fill('Балл пробного теста ≥ 1500');
  await dialog.getByLabel('Шаг к цели').selectOption({ label: 'Подготовиться к SAT' });
  await dialog.getByLabel('Награда, XP').fill('300');
  await dialog.getByRole('button', { name: 'Добавить веху' }).click();
  await dialog.getByLabel('Веха 1').fill('Диагностический тест');
  await dialog.getByRole('button', { name: 'Создать цель' }).click();
  await expect(dialog).toBeHidden();

  const card = page.getByTestId('goal-card').filter({ hasText: '1500 на пробном SAT' });
  await expect(card).toContainText('Шаг к: Подготовиться к SAT');
  await expect(card).toContainText('0 из 1');

  await card.getByRole('button', { name: 'Квест для цели' }).click();
  await fillQuest(page, { title: 'Пробный SAT №1', xp: 100 });
  await expect(card).toContainText('0 из 2');
  // Checkboxes reflect saved data, so they flip once the change is committed.
  await card.getByRole('checkbox', { name: 'Диагностический тест' }).click();
  await expect(card.getByRole('checkbox', { name: 'Диагностический тест' })).toBeChecked();
  await expect(card).toContainText('1 из 2');

  await page.goto('/#/quests');
  await page.getByRole('button', { name: 'Завершить «Пробный SAT №1»' }).click();
  await page.goto('/#/goals');
  await expect(card).toContainText('2 из 2');

  await card.getByRole('button', { name: /Отметить достигнутой/ }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'GOAL ACHIEVED' })).toContainText(
    '+300 XP',
  );
  await page.goto('/#/');
  await expect(page.getByTestId('xp-into-level')).toHaveText('400');
  await expect(page.getByTestId('dashboard-goals')).toContainText(
    'Поступить в подходящий университет Китая',
  );

  await page.goto('/#/goals');
  await page.getByLabel('Какие цели показывать').selectOption('achieved');
  await page.getByTestId('goal-card').getByRole('button', { name: 'Вернуть в работу' }).click();
  await page.goto('/#/');
  await expect(page.getByTestId('xp-into-level')).toHaveText('100');
  expect(problems).toEqual([]);
});

test('ROAD TO CHINA: structure from the spec and user-entered requirements', async ({ page }) => {
  await startFresh(page);
  await createRoadToChina(page);

  await expect(page.getByTestId('chapter')).toHaveCount(5);
  await expect(page.getByTestId('stage')).toHaveCount(12);
  await expect(page.getByTestId('campaign-progress')).toHaveText('Этапов пройдено: 0 из 12');
  await expect(page.getByTestId('stage').first()).toContainText(
    'Изучить актуальные требования университетов',
  );

  // Requirements are questions with empty answers — nothing is built in.
  const rows = page.getByTestId('requirements').getByRole('listitem');
  await expect(rows).toHaveCount(8);
  const first = rows.first();
  await expect(first.getByLabel('Что нужно выяснить')).toHaveValue(
    'Tsinghua University: Требования к языку',
  );
  await expect(first.getByLabel('Значение')).toHaveValue('');

  await first.getByLabel('Значение').fill('Уточнить на сайте приёмной комиссии');
  await first.getByLabel('Источник (ссылка)').fill('https://example.edu/admissions');
  await first.getByLabel('Дата проверки').fill('2026-12-22');
  await first.getByLabel('Дата проверки').blur();
  await expect(first.getByRole('link', { name: 'Открыть источник' })).toHaveAttribute(
    'href',
    'https://example.edu/admissions',
  );

  await page.reload();
  await expect(rows.first().getByLabel('Значение')).toHaveValue(
    'Уточнить на сайте приёмной комиссии',
  );
  // Script links never become clickable.
  await rows.nth(1).getByLabel('Источник (ссылка)').fill('javascript:alert(1)');
  await rows.nth(1).getByLabel('Источник (ссылка)').blur();
  await expect(rows.nth(1).getByRole('link')).toHaveCount(0);

  // The campaign is offered once.
  await page.goto('/#/campaigns');
  await page.getByRole('button', { name: 'Новая кампания' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: /ROAD TO CHINA/ })).toHaveCount(
    0,
  );
});

test('one SAT quest raises XP, the skill and the campaign together', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);

  await page.goto('/#/skills');
  await page.getByRole('button', { name: 'Новый навык' }).click();
  await page.getByRole('dialog').getByLabel('Название').fill('SAT Math');
  await page.getByRole('dialog').getByRole('button', { name: 'Создать навык' }).click();

  await createRoadToChina(page);
  const stage = page.getByTestId('stage').filter({ hasText: 'Подготовиться к SAT' });
  await stage.getByRole('button', { name: 'Квест для этапа' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Кампания', { exact: true })).toHaveValue(/.+/);
  await dialog.getByLabel('Навыки').selectOption({ label: 'SAT Math' });
  await fillQuest(page, { title: 'Пробный SAT', xp: 200 });

  await expect(stage).toContainText('квесты: 0 / 1');
  await stage.getByRole('button', { name: 'Завершить «Пробный SAT»' }).click();

  await expect(page.getByTestId('toast').filter({ hasText: 'QUEST COMPLETED' })).toContainText(
    '+200 XP',
  );
  await expect(page.getByTestId('toast').filter({ hasText: 'SKILL UP' })).toContainText(
    'SAT Math — уровень 1',
  );
  await expect(page.getByTestId('toast').filter({ hasText: 'STAGE CLEARED' })).toContainText(
    'ROAD TO CHINA — Подготовиться к SAT',
  );
  // Two achievements are earned at the same moment. That is more than fits on the screen, and
  // the result of the quest with its "Undo" must not be the one that disappears.
  const completed = page.getByTestId('toast').filter({ hasText: 'QUEST COMPLETED' });
  await expect(page.getByTestId('toast').filter({ hasText: 'Первый квест' })).toBeVisible();
  await expect(completed.getByRole('button', { name: 'Отменить' })).toBeVisible();
  await expect(stage).toHaveAttribute('data-passed', 'true');
  await expect(page.getByTestId('campaign-progress')).toHaveText('Этапов пройдено: 1 из 12');

  await page.goto('/#/');
  await expect(page.getByTestId('xp-into-level')).toHaveText('200');
  await expect(page.getByTestId('dashboard-campaigns')).toContainText('ROAD TO CHINA');
  await expect(page.getByTestId('dashboard-campaigns')).toContainText('1 / 12');
  await page.goto('/#/skills');
  await page.getByRole('button', { name: 'Список' }).click();
  await expect(
    page.getByTestId('skill-list').getByRole('button', { name: /SAT Math/ }),
  ).toContainText('100 / 246 XP');
  expect(problems).toEqual([]);
});

test('a custom campaign is built, cleared, completed for a reward and reopened', async ({
  page,
}) => {
  await startFresh(page);
  await page.goto('/#/campaigns');
  await page.getByRole('button', { name: 'Выбрать кампанию' }).click();
  await page.getByRole('dialog').getByPlaceholder('Своё название').fill('Релиз SYSTEM 1.0');
  await page.getByRole('dialog').getByRole('button', { name: 'Создать', exact: true }).click();
  await expect(page.locator('#main')).toContainText('В кампании пока нет этапов');

  await page.getByRole('button', { name: 'Добавить этапы' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Название главы 1').fill('Стабилизация');
  for (const [index, title] of ['Закрыть баги', 'Собрать установщик'].entries()) {
    await editor.getByRole('button', { name: 'Добавить этап' }).click();
    await editor.getByLabel(`Глава 1, этап ${index + 1}`).fill(title);
  }
  await editor.getByLabel('Награда, XP').fill('1200');
  await editor.getByRole('button', { name: 'Сохранить' }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByTestId('stage')).toHaveCount(2);

  const complete = page.getByRole('button', { name: 'Завершить кампанию' });
  await expect(complete).toBeDisabled();
  for (const title of ['Закрыть баги', 'Собрать установщик']) {
    const box = page.getByTestId('stage').filter({ hasText: title }).getByRole('checkbox');
    await box.click();
    await expect(box).toBeChecked();
  }
  await expect(page.getByTestId('campaign-progress')).toHaveText('Этапов пройдено: 2 из 2');
  await complete.click();

  await expect(page.getByTestId('level-up')).toContainText('Уровень 1 → 2');
  await page.getByTestId('level-up').getByRole('button', { name: 'Продолжить' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'CAMPAIGN COMPLETED' })).toContainText(
    '+1200 XP',
  );
  await expect(page.locator('#main')).toContainText('Пройдена');

  await page.getByRole('button', { name: 'Вернуть в работу' }).click();
  await page.goto('/#/');
  await expect(page.getByTestId('xp-into-level')).toHaveText('0');
  await expect(page.getByText('Уровень 1').first()).toBeVisible();
});
