import { expect, test } from '@playwright/test';
import { createQuest, startFresh, watchConsole } from './helpers';

test('habits: create, complete, undo, partial, starter set and restart', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await page.goto('/#/habits');
  await expect(page.locator('#main')).toContainText('Привычек пока нет');

  await page.getByRole('button', { name: 'Новая привычка' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Создать привычку' }).click();
  await expect(dialog).toContainText('Назови привычку');
  await dialog.getByLabel('Название').fill('Английский 20 минут');
  await dialog.getByLabel('Опыт за выполнение').fill('20');
  await dialog.getByRole('button', { name: 'Создать привычку' }).click();
  await expect(dialog).toBeHidden();

  const card = page.getByTestId('habit-card').filter({ hasText: 'Английский 20 минут' });
  await expect(card).toContainText('Каждый день');
  await expect(card).toContainText('всего 0 отметок');

  await card.getByRole('button', { name: /Отметить «Английский 20 минут»/ }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Привычка выполнена' })).toContainText(
    '+20 XP',
  );
  await expect(card).toHaveAttribute('data-done', 'true');
  await expect(card).toContainText('всего 1 отметка');

  // The mark survives a restart and cannot be given twice for the same day.
  await page.reload();
  await expect(card).toHaveAttribute('data-done', 'true');
  await page.goto('/#/profile');
  await expect(page.locator('#main')).toContainText('20 / 1 000 XP');

  // Undo takes the XP back.
  await page.goto('/#/habits');
  await card.getByRole('button', { name: /Снять отметку «Английский 20 минут»/ }).click();
  await expect(card).toHaveAttribute('data-done', 'false');
  await expect(card).toContainText('всего 0 отметок');

  // A partial completion earns half.
  await card.getByRole('button', { name: 'Сделано частично' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: '+10 XP' })).toBeVisible();
  await expect(card).toHaveAttribute('data-done', 'true');

  // Examples: the personal one is never pre-selected.
  await page.getByRole('button', { name: 'Примеры' }).click();
  await expect(dialog.getByRole('checkbox', { name: 'Намаз' })).not.toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: 'Чтение' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Добавить выбранные' }).click();
  await expect(page.getByTestId('habit-card')).toHaveCount(9);
  await expect(page.getByTestId('habit-card').filter({ hasText: 'Намаз' })).toHaveCount(0);

  // Today's habits appear on the dashboard and can be ticked there.
  await page.goto('/#/');
  const today = page.getByTestId('today-habits');
  await expect(today.getByRole('listitem')).toHaveCount(9);
  await today.getByRole('button', { name: /Отметить «Чтение»/ }).click();
  await expect(today.getByRole('button', { name: /Снять отметку «Чтение»/ })).toBeVisible();

  expect(problems).toEqual([]);
});

test('habits: weekdays, pause and delete', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await page.goto('/#/habits');
  await page.getByRole('button', { name: 'Новая привычка' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Название').fill('Растяжка');
  await dialog.getByRole('button', { name: 'Несколько раз в неделю' }).click();
  await dialog.getByLabel('Сколько раз в неделю').selectOption('3');
  await dialog.getByRole('button', { name: 'Создать привычку' }).click();
  const card = page.getByTestId('habit-card').filter({ hasText: 'Растяжка' });
  await expect(card).toContainText('3 раза в неделю');
  await expect(card).toContainText('На этой неделе: 0 из 3');

  await card.getByRole('button', { name: 'Пауза' }).click();
  await expect(card).toContainText('На паузе');
  await page.goto('/#/');
  await expect(page.getByTestId('today-habits')).toHaveCount(0);

  await page.goto('/#/habits');
  await card.getByRole('button', { name: 'Удалить «Растяжка»' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить' }).click();
  await expect(page.getByTestId('habit-card')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('focus: a session survives a restart, pays for real minutes and offers a break', async ({
  page,
}) => {
  const problems = watchConsole(page);
  await page.clock.install({ time: new Date('2026-03-10T10:00:00+05:00') });
  await startFresh(page);
  await createQuest(page, { title: 'Разбор варианта SAT', xp: 80 });

  await page.goto('/#/focus');
  await page.getByLabel('Задача').selectOption({ label: 'Разбор варианта SAT' });
  await page.getByRole('button', { name: 'Начать сессию' }).click();
  await expect(page.getByTestId('focus-clock')).toHaveText('25:00');
  await expect(page.getByTestId('focus-panel')).toContainText('Разбор варианта SAT');

  await page.clock.fastForward('12:00');
  await expect(page.getByTestId('focus-clock')).toHaveText('13:00');

  // Restart in the middle: the timer keeps counting from where it was.
  await page.reload();
  await expect(page.getByTestId('focus-clock')).toHaveText('13:00');

  // Paused time is not counted.
  await page.getByRole('button', { name: 'Пауза' }).click();
  await page.clock.fastForward('30:00');
  await expect(page.getByTestId('focus-clock')).toHaveText('13:00');
  await page.getByRole('button', { name: 'Продолжить' }).click();

  // The indicator follows to other screens.
  await page.goto('/#/quests');
  await expect(page.getByTestId('focus-indicator')).toContainText('13:00');
  await page.getByTestId('focus-indicator').click();

  await page.getByRole('button', { name: 'Завершить' }).click();
  await expect(
    page.getByTestId('toast').filter({ hasText: 'Сессия фокуса завершена' }),
  ).toContainText('12 мин работы — +12 XP');
  await expect(page.getByTestId('focus-panel')).toContainText('Перерыв');
  await expect(page.getByTestId('focus-clock')).toHaveText('05:00');
  await page.getByRole('button', { name: 'Закончить перерыв' }).click();
  await expect(page.getByRole('button', { name: 'Начать сессию' })).toBeVisible();

  await expect(page.getByTestId('focus-history').getByRole('listitem')).toHaveCount(1);
  await expect(page.getByTestId('focus-today')).toHaveText('Сегодня: сессий — 1, минут — 12');

  // The quest stays open, the XP is in the ledger.
  await page.goto('/#/quests');
  await expect(page.getByRole('button', { name: 'Завершить «Разбор варианта SAT»' })).toBeVisible();
  await page.goto('/#/profile');
  await expect(page.locator('#main')).toContainText('12 / 1 000 XP');
  expect(problems).toEqual([]);
});

test('focus: the timer finishes on its own, a very short session earns nothing', async ({
  page,
}) => {
  const problems = watchConsole(page);
  await page.clock.install({ time: new Date('2026-03-10T10:00:00+05:00') });
  await startFresh(page);
  await page.goto('/#/focus');

  await page.getByLabel('Работа, минут').fill('0');
  await expect(page.getByRole('alert')).toContainText('от 1 до 180');
  await expect(page.getByRole('button', { name: 'Начать сессию' })).toBeDisabled();

  await page.getByRole('button', { name: '50 / 10' }).click();
  await page.getByRole('button', { name: 'Начать сессию' }).click();
  await expect(page.getByTestId('focus-clock')).toHaveText('50:00');
  await page.clock.fastForward('50:01');
  await expect(page.getByTestId('focus-panel')).toContainText('Перерыв');
  await page.clock.fastForward('10:01');
  await expect(page.getByRole('button', { name: 'Начать сессию' })).toBeVisible();
  await expect(page.getByTestId('focus-today')).toHaveText('Сегодня: сессий — 1, минут — 50');

  // Cancelled sessions leave no trace.
  await page.getByRole('button', { name: 'Начать сессию' }).click();
  await page.clock.fastForward('08:00');
  await page.getByRole('button', { name: 'Отменить без записи' }).click();
  await expect(page.getByTestId('focus-history').getByRole('listitem')).toHaveCount(1);

  // Two minutes are recorded but earn no XP.
  await page.getByRole('button', { name: 'Начать сессию' }).click();
  await page.clock.fastForward('02:00');
  await page.getByRole('button', { name: 'Завершить' }).click();
  await expect(page.getByTestId('focus-history').getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: 'Закончить перерыв' }).click();
  await page.goto('/#/');
  await expect(page.locator('#main')).toContainText('50 / 1 000 XP');
  expect(problems).toEqual([]);
});

test('recovery: nothing is lost, deadlines move, the mode ends on request', async ({ page }) => {
  const problems = watchConsole(page);
  await page.clock.install({ time: new Date('2026-03-10T10:00:00+05:00') });
  await startFresh(page);

  await page.goto('/#/quests');
  await page.getByRole('button', { name: 'Новый квест' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Название').fill('Эссе по истории');
  await dialog.getByLabel('Дедлайн').fill('2026-03-11T18:00');
  await dialog.getByRole('button', { name: 'Создать квест' }).click();
  await expect(dialog).toBeHidden();
  await createQuest(page, { title: 'Сделано до болезни', xp: 60 });
  await page.getByRole('button', { name: 'Завершить «Сделано до болезни»' }).click();

  await page.goto('/#/recovery');
  await expect(page.getByTestId('recovery-panel')).toHaveAttribute('data-active', 'false');
  await page.getByLabel('Вернуться после').fill('2026-03-09');
  await page.getByRole('button', { name: 'Включить режим восстановления' }).click();
  await expect(page.locator('#main')).toContainText('Выбери сегодняшний день или дату в будущем');

  await page.getByLabel('Вернуться после').fill('2026-03-13');
  await page.getByLabel('Заметка для себя').fill('Простуда');
  await page.getByRole('button', { name: 'Включить режим восстановления' }).click();
  await expect(
    page.getByTestId('toast').filter({ hasText: 'Режим восстановления включён' }),
  ).toContainText('Перенесён срок 1 квеста');
  await expect(page.getByTestId('recovery-panel')).toHaveAttribute('data-active', 'true');
  await expect(page.getByTestId('recovery-panel')).toContainText('Простуда');

  // The dashboard rests, the XP is untouched, and the mode survives a restart.
  await page.goto('/#/');
  await expect(page.getByTestId('recovery-banner')).toBeVisible();
  await expect(page.getByTestId('dashboard-rest')).toBeVisible();
  await expect(page.locator('#main')).toContainText('60 / 1 000 XP');
  await page.reload();
  await expect(page.getByTestId('recovery-banner')).toBeVisible();

  await page.goto('/#/quests');
  await expect(page.getByTestId('quest-card').filter({ hasText: 'Эссе по истории' })).toContainText(
    '13',
  );

  await page.goto('/#/recovery');
  await page.getByRole('button', { name: 'Вернуться к делам' }).click();
  await expect(page.getByTestId('recovery-panel')).toHaveAttribute('data-active', 'false');
  await page.goto('/#/');
  await expect(page.getByTestId('recovery-banner')).toHaveCount(0);
  await expect(page.locator('#main')).toContainText('60 / 1 000 XP');
  expect(problems).toEqual([]);
});
