import { expect, test, type Page } from '@playwright/test';
import { createQuest, expectNoHorizontalOverflow, startFresh, watchConsole } from './helpers';

// A Monday morning in Tashkent.
const MONDAY = new Date('2026-03-02T09:00:00+05:00');

async function complete(page: Page, title: string): Promise<void> {
  await page.goto('/#/quests');
  const card = page.getByTestId('quest-card').filter({ hasText: title });
  await card.getByRole('button', { name: /^Завершить/ }).click();
  await expect(page.getByTestId('toast').filter({ hasText: title }).last()).toBeVisible();
}

test('analytics is empty until something is done', async ({ page }) => {
  await startFresh(page);
  await page.goto('/#/analytics');
  await expect(page.getByRole('heading', { name: 'Аналитика', level: 1 })).toBeVisible();
  await expect(page.locator('#main')).toContainText('Пока нечего считать');
  await expect(page.locator('#main')).not.toContainText('Раздел откроется на этапе');
  await expect(page.getByTestId('total-xp')).toHaveCount(0);
});

test('analytics counts what was done, by day, source and weekday', async ({ page }) => {
  const problems = watchConsole(page);
  await page.clock.install({ time: MONDAY });
  await startFresh(page);

  await createQuest(page, { title: 'Пробный вариант', xp: 80, attribute: 'knowledge' });
  await complete(page, 'Пробный вариант');
  // Wednesday.
  await page.clock.fastForward('48:00:00');
  await createQuest(page, { title: 'Эссе', xp: 60, attribute: 'communication' });
  await complete(page, 'Эссе');

  await page.goto('/#/analytics');
  await page.getByRole('button', { name: '7 дней' }).click();
  await expect(page.getByTestId('total-xp')).toHaveText('140');
  await expect(page.getByTestId('total-quests')).toHaveText('2');
  await expect(page.getByTestId('total-activeDays')).toHaveText('2');
  await expect(page.getByTestId('total-focusMinutes')).toHaveText('0');
  await expect(page.getByTestId('by-source')).toContainText('Квест');
  await expect(page.getByTestId('by-source')).toContainText('140 XP');
  await expect(page.getByTestId('by-attribute').getByRole('listitem')).toHaveText([
    /Знания.*80 XP/,
    /Коммуникация.*60 XP/,
  ]);
  // One Monday and one Wednesday in the last seven days.
  const weekdays = page.getByTestId('by-weekday').getByRole('listitem');
  await expect(weekdays).toHaveCount(7);
  await expect(weekdays.nth(0)).toContainText('понедельник');
  await expect(weekdays.nth(0)).toContainText('80 XP');
  await expect(weekdays.nth(2)).toContainText('60 XP');
  await expect(weekdays.nth(6)).toContainText('0 XP');

  // The charts are drawn, one column per day.
  await expect(page.getByTestId('chart-xp').locator('.recharts-bar-rectangle')).toHaveCount(2);
  await expect(page.getByTestId('chart-quests').locator('svg')).toBeVisible();
  await expectNoHorizontalOverflow(page, 'analytics charts');

  // Every charted number is also in the table.
  await page.getByRole('button', { name: 'Показать таблицей' }).click();
  const rows = page.getByTestId('analytics-table').locator('tbody tr');
  await expect(rows).toHaveCount(7);
  await expect(rows.filter({ hasText: '2 мар.' })).toContainText('80');
  await expect(rows.filter({ hasText: '4 мар.' })).toContainText('60');
  await expectNoHorizontalOverflow(page, 'analytics table');

  // Long ranges are grouped by week.
  await page.getByRole('button', { name: '90 дней' }).click();
  await expect(page.getByTestId('analytics-table').locator('thead')).toContainText('Неделя');
  await expect(rows.last()).toContainText('2 мар. – 4 мар.');
  await expect(rows.last()).toContainText('140');
  await expect(page.getByTestId('total-xp')).toHaveText('140');

  // An undone quest leaves the numbers; nothing here is a penalty.
  await page.goto('/#/');
  await page.getByRole('button', { name: /^Отменить завершение/ }).click();
  await page.goto('/#/analytics');
  await expect(page.getByTestId('total-xp')).toHaveText('80');
  await expect(page.getByTestId('total-quests')).toHaveText('1');

  // Ten days later the week is quiet, and the comparison says so without alarm.
  await page.clock.fastForward(10 * 24 * 60 * 60 * 1000);
  await page.reload();
  await page.getByRole('button', { name: '7 дней' }).click();
  await expect(page.getByTestId('total-xp')).toHaveText('0');
  await page.getByRole('button', { name: '30 дней' }).click();
  await expect(page.getByTestId('total-xp')).toHaveText('80');
  expect(problems).toEqual([]);
});
