import { expect, test } from '@playwright/test';
import { createQuest, expectNoHorizontalOverflow, startFresh } from './helpers';

const WIDTHS = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920, 2560, 3840];
const PAGES = [
  '/#/',
  '/#/quests',
  '/#/profile',
  '/#/settings',
  '/#/skills',
  '/#/goals',
  '/#/campaigns',
  '/#/habits',
  '/#/focus',
  '/#/recovery',
  '/#/calendar',
  '/#/projects',
  '/#/library',
  '/#/knowledge',
  '/#/journal',
  '/#/upgrades',
  '/#/ai',
  '/#/achievements',
  '/#/notifications',
  '/#/challenges',
  '/#/bosses',
  '/#/shop',
  '/#/inventory',
  '/#/analytics',
];

test('no page scrolls sideways at any supported width', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'viewport is set explicitly here');
  test.setTimeout(240_000);
  await startFresh(page);
  await createQuest(page, {
    title: 'Очень длинное название квеста для проверки переносов и переполнения интерфейса',
    recurrence: 'daily',
  });
  await page.goto('/#/skills');
  await page.getByRole('button', { name: 'Стартовый набор' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить навыки' }).click();
  await expect(page.getByTestId('skill-map')).toBeVisible();
  await page.goto('/#/goals');
  await page.getByRole('button', { name: /Цели из ТЗ/ }).click();
  await expect(page.getByTestId('goal-card')).toHaveCount(10);
  await page.goto('/#/campaigns');
  await page.getByRole('button', { name: 'Выбрать кампанию' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /ROAD TO CHINA/ })
    .click();
  await expect(page.getByTestId('stage')).toHaveCount(12);
  await page.goto('/#/habits');
  await page.getByRole('button', { name: 'Примеры' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить выбранные' }).click();
  await expect(page.getByTestId('habit-card')).toHaveCount(8);
  await page.goto('/#/calendar');
  await page.getByRole('button', { name: 'Моё расписание' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'расписания' })).toBeVisible();
  await page.goto('/#/projects');
  await page.getByRole('button', { name: 'Проекты из ТЗ' }).click();
  await expect(page.getByTestId('project-card')).toHaveCount(7);
  await page.getByTestId('project-card').first().click();
  await page.getByRole('button', { name: 'Добавить на доску' }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Название')
    .fill('Очень длинное название задачи на доске проекта');
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click();
  await expect(page.getByTestId('board-item')).toHaveCount(1);
  const projectPage = `/${new URL(page.url()).hash}`;
  await page.goto('/#/library');
  await page.getByRole('button', { name: 'Новый материал' }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Название')
    .fill('Очень длинное название учебника для проверки переносов в карточке');
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить материал' }).click();
  await expect(page.getByTestId('book-card')).toHaveCount(1);
  await page.goto('/#/journal');
  await page.getByRole('button', { name: 'Новая запись' }).click();
  await page
    .getByTestId('journal-form')
    .getByLabel('Запись', { exact: true })
    .fill('Длинная запись без пробелов: ' + 'оченьдлинноеслово'.repeat(12));
  await page.getByTestId('journal-form').getByRole('button', { name: 'Сохранить запись' }).click();
  await expect(page.getByTestId('journal-entry')).toHaveCount(1);
  const campaignPage = `/${new URL(page.url()).hash}`;

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 768 ? 720 : 900 });
    for (const path of [...PAGES, campaignPage, projectPage]) {
      await page.goto(path);
      await expect(page.locator('#main')).toBeVisible();
      await expectNoHorizontalOverflow(page, `at ${width}px on ${path}`);
    }
    // The quest window must fit too.
    await page.goto('/#/quests');
    await page.getByRole('button', { name: 'Новый квест' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= width, `dialog fits at ${width}px`).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  }
});

test('every menu section opens a screen', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'sidebar is desktop-only');
  await startFresh(page);
  const links = page.getByRole('complementary').getByRole('link');
  await expect(links).toHaveCount(23);
  await links.filter({ hasText: 'Дерево навыков' }).click();
  await expect(page.locator('#main')).toContainText('Навыков пока нет');
  for (const name of ['Боссы', 'Достижения', 'Магазин наград', 'Уведомления']) {
    await links.filter({ hasText: name }).click();
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(page.locator('#main')).not.toContainText('Раздел откроется на этапе');
  }
  // No section is a placeholder any more.
  for (const name of ['Аналитика', 'Испытания', 'Инвентарь']) {
    await links.filter({ hasText: name }).click();
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(page.locator('#main')).not.toContainText('Раздел откроется на этапе');
  }
});

test('the menu can be collapsed, reordered and trimmed, and remembers it', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'sidebar is desktop-only');
  await startFresh(page);
  const sidebar = page.getByRole('complementary');

  await sidebar.getByRole('button', { name: 'Настроить меню' }).click();
  await sidebar.getByRole('button', { name: 'Поднять «Квесты» выше' }).click();
  await sidebar.getByRole('button', { name: 'Скрыть «Боссы»' }).click();
  await sidebar.getByRole('button', { name: 'Готово' }).click();
  await sidebar.getByRole('button', { name: 'Свернуть меню' }).click();
  // The button flips only after the change is committed — then it is safe to restart.
  await expect(sidebar.getByRole('button', { name: 'Развернуть меню' })).toBeVisible();

  await page.reload();
  await expect(sidebar.getByRole('button', { name: 'Развернуть меню' })).toBeVisible();
  await sidebar.getByRole('button', { name: 'Развернуть меню' }).click();
  // Labels appear once the expanded state is committed.
  await expect(sidebar.getByRole('link').first()).toHaveText('Главная');
  const labels = await sidebar.getByRole('link').allInnerTexts();
  expect(labels.slice(0, 3).map((text) => text.trim())).toEqual(['Главная', 'Квесты', 'Профиль']);
  expect(labels.join('|')).not.toContain('Боссы');
});

test('phone layout: bottom navigation, quick add and the section sheet', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'phone-only');
  await startFresh(page);
  await expect(page.getByRole('complementary')).toBeHidden();

  const nav = page.getByRole('navigation', { name: 'Главное меню' });
  await nav.getByRole('button', { name: 'Новый квест' }).click();
  await page.getByRole('dialog').getByLabel('Название').fill('Квест с телефона');
  await page.getByRole('dialog').getByRole('button', { name: 'Создать квест' }).click();

  await nav.getByRole('link', { name: 'Квесты' }).click();
  const card = page.getByTestId('quest-card').filter({ hasText: 'Квест с телефона' });
  await card.getByRole('button', { name: /^Завершить/ }).tap();
  await expect(page.getByTestId('toast').filter({ hasText: 'QUEST COMPLETED' })).toBeVisible();
  // A finished one-off quest leaves the active list; the empty state says so plainly.
  await expect(card).toBeHidden();
  await expect(page.locator('#main')).toContainText('Активных квестов нет');

  await nav.getByRole('button', { name: 'Ещё' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Настройки' }).click();
  await expect(page.getByRole('heading', { name: 'Настройки', level: 1 })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('keyboard: skip link, focus trap in windows, Escape closes', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'keyboard flow is checked on desktop');
  await startFresh(page);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Перейти к содержимому' })).toBeFocused();

  await page.goto('/#/quests');
  await page.getByRole('button', { name: 'Новый квест' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Название')).toBeFocused();
  for (let index = 0; index < 40; index += 1) await page.keyboard.press('Tab');
  expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
