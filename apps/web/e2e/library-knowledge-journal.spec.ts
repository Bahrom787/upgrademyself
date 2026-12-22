import { expect, test } from '@playwright/test';
import { startFresh, watchConsole } from './helpers';

const NOW = new Date('2026-03-10T10:00:00+05:00');

test('library: XP follows real progress, never exceeds the reward, undo takes it back', async ({
  page,
}) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await page.goto('/#/library');
  await expect(page.locator('#main')).toContainText('Библиотека пуста');

  await page.getByRole('button', { name: 'Новый материал' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Добавить материал' }).click();
  await expect(dialog).toContainText('Назови материал');
  await dialog.getByLabel('Название').fill('The Official SAT Study Guide');
  await dialog.getByLabel('Автор или источник').fill('College Board');
  await dialog.getByLabel('Всего').fill('300');
  await dialog.getByLabel('Опыт за весь материал').fill('600');
  await dialog.getByLabel('Ссылка').fill('javascript:alert(1)');
  await dialog.getByRole('button', { name: 'Добавить материал' }).click();
  await expect(dialog).toContainText('Нужен адрес, начинающийся с https://');
  await dialog.getByLabel('Ссылка').fill('https://example.org/sat');
  await dialog.getByRole('button', { name: 'Добавить материал' }).click();
  await expect(dialog).toBeHidden();

  const card = page.getByTestId('book-card');
  await expect(card).toContainText('В планах');
  await expect(card.getByTestId('book-progress')).toHaveText('0 из 300 стр.');

  await card.getByRole('button', { name: 'Отметить прогресс' }).click();
  await dialog.getByLabel('Сколько страниц пройдено').fill('30');
  await expect(dialog.getByTestId('reading-preview')).toHaveText('За эту запись: +60 XP');
  await dialog.getByLabel('Потрачено минут').fill('45');
  await dialog.getByRole('button', { name: 'Записать' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Прогресс записан' })).toContainText(
    '+60 XP',
  );
  await expect(card.getByTestId('book-progress')).toContainText('30 из 300 стр.');
  await expect(card).toContainText('60 / 600 XP');
  await expect(card).toContainText('В процессе');

  // More than is left only counts what is left.
  await card.getByRole('button', { name: 'Отметить прогресс' }).click();
  await dialog.getByLabel('Сколько страниц пройдено').fill('5000');
  await dialog.getByRole('button', { name: 'Записать' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Материал пройден' })).toContainText(
    '+540 XP',
  );
  await expect(card).toHaveAttribute('data-finished', 'true');
  await expect(card).toContainText('600 / 600 XP');
  await expect(card.getByRole('button', { name: 'Отметить прогресс' })).toHaveCount(0);

  await card.getByRole('button', { name: 'Отменить последнюю запись' }).click();
  await expect(card.getByTestId('book-progress')).toContainText('30 из 300 стр.');
  await page.reload();
  await expect(card).toContainText('60 / 600 XP');

  await page.getByRole('button', { name: 'Пройдено' }).click();
  await expect(page.locator('#main')).toContainText('В этой группе пока пусто.');
  await page.getByRole('button', { name: 'Все', exact: true }).click();

  await card.getByRole('button', { name: /Удалить «The Official/ }).click();
  await dialog.getByRole('button', { name: 'Удалить' }).click();
  await expect(page.locator('#main')).toContainText('Библиотека пуста');
  await page.goto('/#/');
  await expect(page.locator('#main')).toContainText('60 / 1 000 XP');
  expect(problems).toEqual([]);
});

test('knowledge base: Markdown, links, backlinks, rename, search and graph', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await page.goto('/#/knowledge');
  await expect(page.locator('#main')).toContainText('Заметок пока нет');

  await page.getByRole('button', { name: 'Новая заметка' }).click();
  const form = page.getByTestId('note-form');
  await form.getByRole('button', { name: 'Создать заметку' }).click();
  await expect(form).toContainText('Нужно название');
  await form.getByLabel('Название').fill('План SAT');
  await form.getByLabel('Папка').fill('SAT');
  await form
    .getByLabel('Текст')
    .fill(
      '# План\n\nСм. [[Алгебра]] и **важное**.\n\n- [x] диагностика\n\n<script>alert(1)</script>',
    );
  await form.getByRole('button', { name: 'Создать заметку' }).click();

  const view = page.getByTestId('note-view');
  await expect(view.getByRole('heading', { name: 'План', exact: true })).toBeVisible();
  await expect(view.locator('strong')).toHaveText('важное');
  // Markup in a note stays text.
  await expect(view).toContainText('<script>alert(1)</script>');
  await expect(view.getByRole('checkbox')).toBeChecked();

  // A link to a note that does not exist yet offers to create it.
  await page.getByTestId('missing-links').getByRole('button', { name: 'Алгебра' }).click();
  await expect(form.getByLabel('Название')).toHaveValue('Алгебра');
  await form.getByLabel('Текст').fill('Формулы сокращённого умножения');
  await form.getByRole('button', { name: 'Создать заметку' }).click();
  await expect(page.getByTestId('backlinks')).toContainText('План SAT');

  // Renaming keeps the link alive.
  await view.getByRole('button', { name: 'Изменить' }).click();
  await form.getByLabel('Название').fill('Линейная алгебра');
  await form.getByRole('button', { name: 'Сохранить' }).click();
  await page.getByTestId('backlinks').getByRole('button', { name: 'План SAT' }).click();
  await expect(view.getByRole('button', { name: 'Линейная алгебра' })).toBeVisible();
  await expect(page.getByTestId('missing-links')).toHaveCount(0);
  await view.getByRole('button', { name: 'Линейная алгебра' }).click();
  await expect(view.getByRole('heading', { name: 'Линейная алгебра' })).toBeVisible();

  // Graph: two notes, one arrow; a node opens its note.
  await page.getByRole('button', { name: 'Граф', exact: true }).click();
  const graph = page.getByTestId('note-graph');
  await expect(graph.locator('.react-flow__node')).toHaveCount(2);
  await expect(graph.locator('.react-flow__edge')).toHaveCount(1);
  await graph.locator('.react-flow__node').filter({ hasText: 'План SAT' }).click();
  await expect(view.getByRole('heading', { name: 'План SAT' })).toBeVisible();

  await page.reload();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByTestId('note-list').getByRole('button')).toHaveCount(2);
  await page.getByLabel('Поиск по заметкам').fill('формулы');
  await expect(page.getByTestId('note-list').getByRole('button')).toHaveCount(1);
  expect(problems).toEqual([]);
});

test('journal: one reward a day, encryption at rest, lock and unlock', async ({ page }) => {
  const problems = watchConsole(page);
  await page.clock.install({ time: NOW });
  await startFresh(page);
  await page.goto('/#/journal');
  await expect(page.locator('#main')).toContainText('В дневнике пока пусто');

  await page.getByRole('button', { name: 'Новая запись' }).click();
  const form = page.getByTestId('journal-form');
  await form.getByRole('button', { name: 'Сохранить запись' }).click();
  await expect(form).toContainText('Напиши хотя бы пару слов');
  await form.getByLabel('Заголовок').fill('Пробный тест');
  await form.getByLabel('Запись', { exact: true }).fill('Набрал 1380. Чтение — слабое место.');
  await form.getByRole('button', { name: 'Сохранить запись' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Запись сохранена' })).toContainText(
    '+10 XP',
  );
  await expect(page.getByTestId('journal-entry')).toContainText('Набрал 1380');

  // A second entry on the same day earns nothing more.
  await page.getByRole('button', { name: 'Новая запись' }).click();
  await form.getByLabel('Запись', { exact: true }).fill('Вечером повторил формулы.');
  await form.getByRole('button', { name: 'Сохранить запись' }).click();
  await expect(page.getByTestId('journal-entry')).toHaveCount(2);

  // Lock: the two passphrases must match and be long enough.
  const secret = 'e2e journal passphrase';
  await page.getByRole('button', { name: 'Поставить пароль' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Пароль дневника').fill(secret);
  await dialog.getByLabel('Пароль ещё раз').fill('something else');
  await dialog.getByRole('checkbox').click();
  await dialog.getByRole('button', { name: 'Зашифровать дневник' }).click();
  await expect(dialog).toContainText('Пароли не совпадают');
  await dialog.getByLabel('Пароль ещё раз').fill(secret);
  await dialog.getByRole('button', { name: 'Зашифровать дневник' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('journal-lock-state')).toHaveText('Дневник защищён паролем');
  await expect(page.getByTestId('journal-entry')).toHaveCount(2);

  // Nothing readable is left in the database.
  const stored = await page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const request = indexedDB.open('system-personal-evolution');
        request.onerror = () => reject(new Error('cannot open the database'));
        request.onsuccess = () => {
          const read = request.result
            .transaction('journalEntries')
            .objectStore('journalEntries')
            .getAll();
          read.onsuccess = () => resolve(JSON.stringify(read.result));
          read.onerror = () => reject(new Error('cannot read the journal'));
        };
      }),
  );
  expect(stored).toContain('"encrypted":true');
  expect(stored).not.toContain('1380');
  expect(stored).not.toContain('Пробный тест');

  // After a restart the journal is closed until the passphrase is given.
  await page.reload();
  await expect(page.getByTestId('journal-locked')).toContainText('Внутри 2 записи');
  await expect(page.getByTestId('journal-entry')).toHaveCount(0);
  await page.getByLabel('Пароль дневника').fill('not the passphrase');
  await page.getByRole('button', { name: 'Открыть' }).click();
  await expect(page.getByTestId('journal-locked')).toContainText('Пароль не подходит');
  await page.getByLabel('Пароль дневника').fill(secret);
  await page.getByRole('button', { name: 'Открыть' }).click();
  await expect(page.getByTestId('journal-entry').filter({ hasText: 'Набрал 1380' })).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать дневник (.md)' }).click();
  expect((await download).suggestedFilename()).toBe('system-journal.md');

  await page.getByRole('button', { name: 'Закрыть дневник' }).click();
  await expect(page.getByTestId('journal-locked')).toBeVisible();
  await page.getByLabel('Пароль дневника').fill(secret);
  await page.getByRole('button', { name: 'Открыть' }).click();
  await page.getByRole('button', { name: 'Снять пароль' }).click();
  await expect(page.getByTestId('journal-lock-state')).toHaveText('Пароль не установлен');
  await page.reload();
  await expect(page.getByTestId('journal-entry')).toHaveCount(2);

  await page.goto('/#/');
  await expect(page.locator('#main')).toContainText('10 / 1 000 XP');
  expect(problems).toEqual([]);
});
