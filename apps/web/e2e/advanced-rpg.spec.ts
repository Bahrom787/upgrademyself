import { expect, test, type Page } from '@playwright/test';
import {
  createQuest,
  expectNoHorizontalOverflow,
  fillQuest,
  startFresh,
  watchConsole,
} from './helpers';

async function completeQuest(page: Page, title: string): Promise<void> {
  await page.goto('/#/quests');
  const card = page.getByTestId('quest-card').filter({ hasText: title });
  await card.getByRole('button', { name: /^Завершить/ }).click();
  await expect(
    page.getByTestId('toast').filter({ hasText: 'QUEST COMPLETED' }).last(),
  ).toBeVisible();
}

test('the first quest earns an achievement, credits and a notification', async ({
  page,
}, testInfo) => {
  const problems = watchConsole(page);
  await startFresh(page);

  await page.goto('/#/achievements');
  await expect(page.getByTestId('achievements-count')).toContainText('Получено 0 из');
  await expect(page.locator('[data-testid="achievement"][data-earned="true"]')).toHaveCount(0);

  await createQuest(page, { title: 'Решить вариант', xp: 80 });
  await completeQuest(page, 'Решить вариант');
  await expect(page.getByTestId('toast').filter({ hasText: 'ACHIEVEMENT UNLOCKED' })).toContainText(
    'Первый квест — +10 SC',
  );

  await page.goto('/#/achievements');
  await expect(page.getByTestId('achievements-count')).toContainText('Получено 1 из');
  const earned = page.locator('[data-testid="achievement"][data-earned="true"]');
  await expect(earned).toHaveCount(1);
  await expect(earned).toContainText('Первый квест');
  await expectNoHorizontalOverflow(page, 'achievements');

  // 13 credits for the quest and 10 for the achievement.
  await page.goto('/#/shop');
  await expect(page.getByTestId('shop-balance')).toHaveText('23');

  // Undoing the quest takes its own reward back; an earned achievement stays, once.
  await page.goto('/#/');
  await page.getByRole('button', { name: /^Отменить завершение/ }).click();
  await expect(page.getByTestId('xp-into-level')).toHaveText('0');
  await page.goto('/#/shop');
  await expect(page.getByTestId('shop-balance')).toHaveText('10');
  await completeQuest(page, 'Решить вариант');
  // Completing it again does not pay the achievement a second time.
  await page.goto('/#/shop');
  await expect(page.getByTestId('shop-balance')).toHaveText('23');

  if (testInfo.project.name === 'desktop') {
    await expect(page.getByTestId('unread-badge')).toHaveText('1');
  } else {
    await expect(page.getByTestId('unread-dot')).toBeVisible();
  }
  await page.goto('/#/notifications');
  const items = page.getByTestId('notification');
  await expect(items).toHaveCount(1);
  await expect(items.first()).toHaveAttribute('data-unread', 'true');
  await expect(items.first()).toContainText('Первый квест');
  await page.getByRole('button', { name: 'Прочитать все' }).click();
  await expect(items.first()).toHaveAttribute('data-unread', 'false');
  await expect(page.getByTestId('unread-badge')).toHaveCount(0);
  await expect(page.getByTestId('unread-dot')).toHaveCount(0);
  await page.reload();
  await expect(items.first()).toHaveAttribute('data-unread', 'false');
  await page.getByRole('button', { name: 'Удалить прочитанные' }).click();
  await expect(page.locator('#main')).toContainText('Уведомлений нет');
  expect(problems).toEqual([]);
});

test('rewards are bought with earned credits, used or returned', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await createQuest(page, { title: 'Тренировка', xp: 80 });
  await completeQuest(page, 'Тренировка');

  await page.goto('/#/shop');
  await expect(page.getByTestId('shop-balance')).toHaveText('23');
  await page.getByRole('button', { name: 'Час игры' }).click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Награда')).toHaveValue('Час игры');
  await dialog.getByLabel('Цена, System Credits').fill('20');
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Новая награда' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Награда').fill('Новая клавиатура');
  await dialog.getByLabel('Цена, System Credits').fill('900');
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog).toBeHidden();

  // What cannot be afforded cannot be bought — and there is no way to top up with money.
  const expensive = page.getByTestId('shop-item').filter({ hasText: 'Новая клавиатура' });
  await expect(expensive.getByRole('button', { name: 'Купить «Новая клавиатура»' })).toBeDisabled();
  await expect(expensive).toContainText('не хватает 877 кредитов');

  await page.getByRole('button', { name: 'Купить «Час игры»' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Награда куплена' })).toBeVisible();
  await expect(page.getByTestId('shop-balance')).toHaveText('3');
  await expect(page.getByRole('button', { name: 'Купить «Час игры»' })).toBeDisabled();
  await expectNoHorizontalOverflow(page, 'shop');

  await page.goto('/#/inventory');
  await expect(page.getByTestId('inventory-item')).toHaveCount(1);
  await page.getByRole('button', { name: 'Вернуть «Час игры»' }).click();
  await expect(page.getByTestId('shop-balance')).toHaveText('23');
  await expect(page.getByTestId('inventory-history')).toContainText('возвращено');

  await page.goto('/#/shop');
  await page.getByRole('button', { name: 'Купить «Час игры»' }).click();
  await expect(page.getByTestId('shop-balance')).toHaveText('3');
  await page.goto('/#/inventory');
  await page.getByRole('button', { name: 'Использовать «Час игры»' }).click();
  await expect(page.getByTestId('inventory-item')).toHaveCount(0);
  await expect(page.getByTestId('inventory-history')).toContainText('использовано');
  await expect(page.getByTestId('shop-balance')).toHaveText('3');

  await page.reload();
  await expect(page.getByTestId('shop-balance')).toHaveText('3');
  await expect(page.getByTestId('inventory-history').getByRole('listitem')).toHaveCount(2);
  await expectNoHorizontalOverflow(page, 'inventory');
  expect(problems).toEqual([]);
});

test('a boss loses health to linked quests and falls to the final blow', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);

  await page.goto('/#/bosses');
  await page.getByRole('button', { name: 'Новый босс' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Имя босса').fill('Пробный IELTS');
  await dialog.getByLabel('Здоровье').fill('150');
  await dialog.getByLabel('Знак').selectOption('tower');
  await dialog.getByRole('button', { name: 'Создать босса' }).click();
  await expect(dialog).toBeHidden();

  const boss = page.getByTestId('boss').filter({ hasText: 'Пробный IELTS' });
  await expect(boss).toHaveAttribute('data-state', 'fighting');
  await expect(boss.getByTestId('boss-hp')).toContainText('Здоровье: 150 из 150');
  await expect(boss).toContainText('+30 XP');

  for (const [title, xp] of [
    ['Listening: два теста', 100],
    ['Writing: эссе', 50],
  ] as const) {
    await boss.getByRole('button', { name: 'Квест против босса' }).click();
    dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel('Босс', { exact: true })).not.toHaveValue('');
    await fillQuest(page, { title, xp });
  }
  await expect(boss.getByTestId('boss-hp')).toContainText('2 квеста');

  await completeQuest(page, 'Listening: два теста');
  await page.goto('/#/bosses');
  await expect(boss.getByTestId('boss-hp')).toContainText('Здоровье: 50 из 150');
  await expect(boss.getByRole('button', { name: 'Финальный удар' })).toHaveCount(0);

  await completeQuest(page, 'Writing: эссе');
  await page.goto('/#/bosses');
  await expect(boss).toHaveAttribute('data-state', 'ready');
  await boss.getByRole('button', { name: 'Финальный удар' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'BOSS DEFEATED' })).toContainText(
    '+30 XP',
  );
  await expect(boss).toHaveAttribute('data-state', 'defeated');
  await expect(boss.getByRole('button', { name: 'Финальный удар' })).toHaveCount(0);
  await expectNoHorizontalOverflow(page, 'bosses');

  // 100 + 50 for the quests and 30 for the boss — paid exactly once.
  await page.reload();
  await expect(boss).toHaveAttribute('data-state', 'defeated');
  await page.goto('/#/');
  await expect(page.getByTestId('xp-into-level')).toHaveText('180');
  expect(problems).toEqual([]);
});

test('a challenge counts real work and pays its reward once', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);

  await page.goto('/#/challenges');
  await page.getByRole('button', { name: '5 квестов за неделю' }).click();
  const weekly = page.getByTestId('challenge').filter({ hasText: '5 квестов за неделю' });
  await expect(weekly).toHaveAttribute('data-state', 'active');
  await expect(weekly.getByTestId('challenge-progress')).toContainText('0 / 5');
  await expect(weekly).toContainText('осталось 7 дней');

  await page.getByRole('button', { name: 'Своё испытание' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Начать испытание' }).click();
  await expect(dialog).toContainText('Нужны название');
  await dialog.getByLabel('Название').fill('Один квест сегодня');
  await dialog.getByLabel('Сколько', { exact: true }).fill('1');
  await dialog.getByLabel('За сколько дней').fill('1');
  await dialog.getByRole('button', { name: 'Начать испытание' }).click();
  await expect(dialog).toBeHidden();
  const mine = page.getByTestId('challenge').filter({ hasText: 'Один квест сегодня' });
  await expect(mine).toContainText('+50 XP');
  await expect(mine.getByRole('button', { name: 'Забрать награду' })).toHaveCount(0);

  await createQuest(page, { title: 'Повторить слова', xp: 60 });
  await completeQuest(page, 'Повторить слова');

  await page.goto('/#/challenges');
  await expect(weekly.getByTestId('challenge-progress')).toContainText('1 / 5');
  await expect(mine).toHaveAttribute('data-state', 'reached');
  await mine.getByRole('button', { name: 'Забрать награду' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'CHALLENGE COMPLETE' })).toContainText(
    '+50 XP',
  );
  await expect(mine).toHaveAttribute('data-state', 'completed');
  await expect(mine.getByRole('button', { name: 'Забрать награду' })).toHaveCount(0);
  await expectNoHorizontalOverflow(page, 'challenges');

  await page.reload();
  await expect(mine).toHaveAttribute('data-state', 'completed');
  await page.goto('/#/');
  await expect(page.getByTestId('xp-into-level')).toHaveText('110');

  // Deleting an unfinished challenge costs nothing.
  await page.goto('/#/challenges');
  await page.getByRole('button', { name: 'Удалить испытание «5 квестов за неделю»' }).click();
  await expect(weekly).toHaveCount(0);
  await page.goto('/#/');
  await expect(page.getByTestId('xp-into-level')).toHaveText('110');
  expect(problems).toEqual([]);
});
