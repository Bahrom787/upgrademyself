import { expect, test } from '@playwright/test';
import { fillQuest, startFresh, watchConsole } from './helpers';

// Tuesday, 10:00 in Tashkent.
const NOW = new Date('2026-03-10T10:00:00+05:00');

test('calendar: routine, free time, clashes, repeats and every view', async ({ page }) => {
  const problems = watchConsole(page);
  await page.clock.install({ time: NOW });
  await startFresh(page);
  await page.goto('/#/calendar');

  await page.getByRole('button', { name: 'Моё расписание' }).click();
  await expect(
    page.getByTestId('toast').filter({ hasText: 'Добавлено 5 событий расписания' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Моё расписание' }).click();
  await expect(
    page.getByTestId('toast').filter({ hasText: 'Добавлено 0 событий расписания' }),
  ).toBeVisible();

  // Day view: school with the commute takes 11.5 h of the 17 h waking day.
  await page.getByRole('button', { name: 'День', exact: true }).click();
  await expect(page.getByTestId('calendar-period')).toContainText('10 марта');
  await expect(page.getByTestId('day-busy')).toHaveText('11 ч 30 мин');
  await expect(page.getByTestId('day-free')).toHaveText('5 ч 30 мин');
  const slots = page.getByTestId('free-slots').getByRole('button');
  await expect(slots).toHaveCount(2);

  // Plan into the free evening window.
  await slots.filter({ hasText: '18:00–23:00' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Начало')).toHaveValue('18:00');
  await dialog.getByLabel('Название').fill('Пробный SAT');
  await dialog.getByLabel('Категория').selectOption('study');
  await dialog.getByRole('button', { name: 'Создать событие' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('calendar-event').filter({ hasText: 'Пробный SAT' })).toBeVisible();
  await expect(page.getByTestId('day-busy')).toHaveText('12 ч 30 мин');

  // A clash with school is pointed out before saving.
  await page.getByRole('button', { name: 'Новое событие' }).click();
  await dialog.getByLabel('Название').fill('Репетитор');
  await dialog.getByLabel('Начало').fill('08:00');
  await dialog.getByLabel('Конец').fill('09:00');
  await expect(dialog.getByTestId('event-conflicts')).toContainText('Школа');
  await dialog.getByLabel('Конец').fill('07:00');
  await dialog.getByRole('button', { name: 'Создать событие' }).click();
  await expect(dialog).toContainText('Конец должен быть позже начала');
  await dialog.getByRole('button', { name: 'Отмена' }).click();

  // Wednesday has karate; removing one day keeps the rest of the series.
  await page.getByRole('button', { name: 'Вперёд' }).click();
  const karate = page.getByTestId('calendar-event').filter({ hasText: 'Каратэ' });
  await expect(karate).toBeVisible();
  await karate.click();
  await dialog.getByRole('button', { name: 'Убрать только этот день' }).click();
  await expect(karate).toHaveCount(0);
  await page.getByRole('button', { name: 'Вперёд' }).click();
  await page.getByRole('button', { name: 'Вперёд' }).click();
  await expect(page.getByTestId('calendar-period')).toContainText('13 марта');
  await expect(karate).toBeVisible();

  // Month → pick a day → back in the day view.
  await page.getByRole('button', { name: 'Месяц', exact: true }).click();
  await expect(page.getByTestId('calendar-period')).toContainText('март 2026');
  await page.locator('[data-testid="month-grid"] [data-day="2026-03-16"]').click();
  await expect(page.getByTestId('calendar-period')).toContainText('16 марта');
  await expect(page.getByTestId('calendar-event').filter({ hasText: 'Школа' })).toBeVisible();

  await page.getByRole('button', { name: 'Неделя', exact: true }).click();
  await expect(page.getByTestId('time-grid')).toBeVisible();
  await page.getByRole('button', { name: 'Год', exact: true }).click();
  await expect(page.getByTestId('year-grid')).toBeVisible();
  await expect(page.getByTestId('calendar-period')).toHaveText('2026');
  await page.getByRole('button', { name: 'Сегодня', exact: true }).click();
  await page.getByRole('button', { name: 'Список', exact: true }).click();
  await expect(page.getByTestId('agenda')).toContainText('Пробный SAT');

  // Everything survives a restart, the chosen view too; the dashboard shows today.
  await page.reload();
  await expect(page.getByTestId('agenda')).toContainText('Пробный SAT');
  await page.goto('/#/');
  await expect(page.getByTestId('today-schedule')).toContainText('Школа');
  await expect(page.getByTestId('today-schedule')).toContainText('Пробный SAT');
  expect(problems).toEqual([]);
});

test('calendar: .ics import shows a preview first, export downloads a file', async ({ page }) => {
  const problems = watchConsole(page);
  await page.clock.install({ time: NOW });
  await startFresh(page);
  await page.goto('/#/calendar');

  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART:20260312T100000Z',
    'DTEND:20260312T110000Z',
    'SUMMARY:Олимпиада по математике',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART;VALUE=DATE:20260314',
    'SUMMARY:<img src=x onerror=alert(1)>',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'SUMMARY:Без даты',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const input = page.getByLabel('Импорт .ics', { exact: true }).first();
  await input.setInputFiles({
    name: 'school.ics',
    mimeType: 'text/calendar',
    buffer: Buffer.from(ics),
  });

  const preview = page.getByTestId('ics-preview');
  await expect(preview).toContainText('Олимпиада по математике');
  // Markup in a title stays text.
  await expect(preview).toContainText('<img src=x onerror=alert(1)>');
  await expect(preview).toContainText('Пропущено записей: 1');
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить 2 события' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Добавлено 2 события' })).toBeVisible();

  await page.getByRole('button', { name: 'Список', exact: true }).click();
  // 10:00 UTC is 15:00 in Tashkent.
  await expect(page.getByTestId('agenda')).toContainText('15:00–16:00');
  await expect(page.getByTestId('agenda')).toContainText('Олимпиада по математике');

  await input.setInputFiles({
    name: 'notes.ics',
    mimeType: 'text/calendar',
    buffer: Buffer.from('hello'),
  });
  await expect(
    page.getByTestId('toast').filter({ hasText: 'Это не файл календаря' }),
  ).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Экспорт .ics' }).click();
  expect((await download).suggestedFilename()).toBe('system-calendar.ics');
  expect(problems).toEqual([]);
});

test('projects: board, quest from an item, roadmap, release, notes and deletion', async ({
  page,
}) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await page.goto('/#/projects');
  await expect(page.locator('#main')).toContainText('Проектов пока нет');
  await page.getByRole('button', { name: 'Проекты из ТЗ' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Добавлено 7 проектов' })).toBeVisible();
  await page.getByRole('button', { name: 'Проекты из ТЗ' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Добавлено 0 проектов' })).toBeVisible();
  await expect(page.getByTestId('project-card')).toHaveCount(7);

  await page.getByTestId('project-card').filter({ hasText: 'AETHER Browser' }).click();
  await expect(page.getByRole('heading', { name: 'AETHER Browser', level: 1 })).toBeVisible();
  await expect(page.locator('#main')).toContainText('Доска пуста');

  // A bug goes onto the board and moves along it.
  await page.getByRole('button', { name: 'Добавить на доску' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click();
  await expect(dialog).toContainText('Назови запись');
  await dialog.getByLabel('Название').fill('Падает при изменении размера окна');
  await dialog.getByLabel('Тип').selectOption('bug');
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click();
  await expect(dialog).toBeHidden();
  const board = page.getByTestId('project-board');
  await expect(board.locator('[data-column="todo"]').getByTestId('board-item')).toHaveCount(1);
  await expect(page.locator('#main')).toContainText('1 открытая ошибка');
  await page.getByRole('button', { name: /Сдвинуть «Падает.*» вправо/ }).click();
  await expect(board.locator('[data-column="doing"]').getByTestId('board-item')).toHaveCount(1);

  // The item becomes a quest; finishing the quest finishes the item.
  await page.getByRole('button', { name: /Создать квест из «Падает/ }).click();
  await expect(dialog.getByLabel('Название')).toHaveValue('Падает при изменении размера окна');
  await expect(dialog.getByLabel('Проект')).toHaveValue(/.+/);
  await fillQuest(page, { title: 'Починить изменение размера окна', xp: 120 });
  await expect(board.getByTestId('board-item')).toContainText('есть квест');

  await page.getByRole('tab', { name: 'Квесты' }).click();
  await page.getByRole('button', { name: 'Завершить «Починить изменение размера окна»' }).click();
  await page.getByRole('tab', { name: 'Доска' }).click();
  await expect(board.locator('[data-column="done"]').getByTestId('board-item')).toHaveCount(1);
  await expect(page.getByTestId('project-progress')).toHaveText('Готово 1 из 1');
  await expect(page.locator('#main')).not.toContainText('открытая ошибка');

  // Roadmap.
  await page.getByRole('tab', { name: 'Дорожная карта' }).click();
  await page.getByLabel('Новая веха').fill('Первая публичная версия');
  await page.getByRole('button', { name: 'Добавить', exact: true }).click();
  await expect(page.getByTestId('project-progress')).toHaveText('Готово 1 из 2');
  await page.getByRole('checkbox', { name: 'Первая публичная версия' }).click();
  await expect(page.getByTestId('project-progress')).toHaveText('Готово 2 из 2');

  // A release needs the whole checklist.
  await page.getByRole('tab', { name: 'Релизы' }).click();
  await page.getByLabel('Новый пункт').fill('Все тесты проходят');
  await page.getByRole('button', { name: 'Добавить', exact: true }).click();
  await page.getByLabel('Версия релиза').fill('0.2.0');
  await expect(page.getByRole('button', { name: 'Записать релиз' })).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Все тесты проходят' }).click();
  await page.getByLabel('Что вошло').fill('Исправлено падение окна');
  await page.getByRole('button', { name: 'Записать релиз' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Релиз записан' })).toBeVisible();
  await expect(page.getByTestId('release-history')).toContainText('0.2.0');
  await expect(page.getByRole('checkbox', { name: 'Все тесты проходят' })).not.toBeChecked();

  // Notes are saved on request and survive a restart.
  await page.getByRole('tab', { name: 'Заметки' }).click();
  await page.getByLabel('Заметки проекта').fill('Движок: Tauri + WebView');
  await expect(page.locator('#main')).toContainText('Есть несохранённые изменения');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.locator('#main')).not.toContainText('Есть несохранённые изменения');
  await page.reload();
  await page.getByRole('tab', { name: 'Заметки' }).click();
  await expect(page.getByLabel('Заметки проекта')).toHaveValue('Движок: Tauri + WebView');

  // Deleting the project keeps the quest and its XP.
  await page.getByRole('button', { name: 'Удалить' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить' }).click();
  await expect(page.getByTestId('project-card')).toHaveCount(6);
  await page.goto('/#/');
  await expect(page.locator('#main')).toContainText('120 / 1 000 XP');
  expect(problems).toEqual([]);
});

test('projects: the repository is read only on request and its answer is not trusted', async ({
  page,
}) => {
  const problems = watchConsole(page);
  const requests: string[] = [];
  await page.route('https://api.github.com/**', async (route) => {
    requests.push(route.request().url());
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        full_name: 'Bahrom787/upgrademyself',
        description: '<script>alert(1)</script> Personal Evolution',
        open_issues_count: 12,
        stargazers_count: 3,
        pushed_at: '2026-03-01T10:00:00Z',
        default_branch: 'main',
      }),
    });
  });
  await startFresh(page);
  await page.goto('/#/projects');
  await page.getByRole('button', { name: 'Новый проект' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Название').fill('SYSTEM');
  await dialog.getByLabel('Репозиторий на GitHub').fill('http://example.com/repo');
  await dialog.getByRole('button', { name: 'Создать проект' }).click();
  await expect(dialog).toContainText('Нужен адрес вида');
  await dialog
    .getByLabel('Репозиторий на GitHub')
    .fill('https://github.com/Bahrom787/upgrademyself');
  await dialog.getByRole('button', { name: 'Создать проект' }).click();
  await expect(page.getByRole('heading', { name: 'SYSTEM', level: 1 })).toBeVisible();

  // Nothing is requested until the button is pressed.
  await expect(page.getByTestId('repo-panel')).toContainText('Только чтение');
  expect(requests).toEqual([]);
  await page.getByRole('button', { name: 'Обновить из GitHub' }).click();
  const info = page.getByTestId('repo-info');
  await expect(info).toContainText('12');
  await expect(info).toContainText('<script>alert(1)</script> Personal Evolution');
  expect(requests).toEqual(['https://api.github.com/repos/Bahrom787/upgrademyself']);
  expect(problems).toEqual([]);
});
