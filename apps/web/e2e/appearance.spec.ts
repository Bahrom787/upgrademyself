import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { createQuest, expectNoHorizontalOverflow, startFresh, watchConsole } from './helpers';

async function openPalette(page: Page, mobile: boolean): Promise<void> {
  if (mobile) {
    await page.getByRole('button', { name: 'Ещё' }).click();
    await page.getByRole('button', { name: 'Поиск и команды' }).click();
  } else {
    await page.keyboard.press('Control+k');
  }
  await expect(page.getByTestId('command-palette')).toBeVisible();
}

const cssVar = (page: Page, name: string) =>
  page.evaluate((key) => document.documentElement.style.getPropertyValue(key), name);

test('command palette: sections, actions, quests and themes', async ({ page }, testInfo) => {
  const problems = watchConsole(page);
  const mobile = testInfo.project.name === 'mobile';
  await startFresh(page);
  await createQuest(page, { title: 'Решить вариант SAT' });
  const palette = page.getByTestId('command-palette');
  const input = palette.getByRole('combobox');

  await openPalette(page, mobile);
  // Nothing typed: actions and sections, but no quests or themes yet.
  await expect(palette.getByRole('option', { name: 'Новый квест' })).toBeVisible();
  await expect(palette.getByRole('option', { name: 'Решить вариант SAT' })).toHaveCount(0);
  await input.fill('анал');
  await expect(palette.getByRole('option')).toHaveCount(1);
  await input.press('Enter');
  await expect(palette).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Аналитика', level: 1 })).toBeVisible();

  await openPalette(page, mobile);
  await input.fill('zzzz');
  await expect(palette).toContainText('Ничего не нашлось');
  await input.fill('вариант');
  const quest = palette.getByRole('option', { name: 'Решить вариант SAT' });
  await expect(quest).toHaveAttribute('aria-selected', 'true');
  await quest.click();
  await expect(page.getByRole('dialog').getByLabel('Название')).toHaveValue('Решить вариант SAT');
  await page.keyboard.press('Escape');

  await openPalette(page, mobile);
  await input.fill('новая привычка');
  await input.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('Новая привычка');
  await page.keyboard.press('Escape');

  // Arrow keys walk the list; the theme is applied and remembered.
  await openPalette(page, mobile);
  await input.fill('тема: c');
  await expect(palette.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
  await input.press('ArrowDown');
  await input.press('ArrowUp');
  await palette.getByRole('option', { name: 'Тема: Crimson' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'crimson');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'crimson');

  if (!mobile) {
    await page.keyboard.press('Control+k');
    await expect(palette).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(palette).toBeHidden();
    await page.getByRole('complementary').getByRole('button', { name: 'Поиск и команды' }).click();
    await expect(palette).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(palette).toBeHidden();
  }
  expect(problems).toEqual([]);
});

test('own theme: create, warn about contrast, export, delete, import', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await page.goto('/#/settings');

  await page.getByRole('button', { name: 'Создать на основе текущей' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Название')).toHaveValue('System Blue — моя');
  await dialog.getByLabel('Название').fill('Моя ночь');
  await dialog.getByLabel('Основной').fill('#ff8800');
  // The preview shows the draft; the app itself has not changed yet.
  await expect(dialog.getByTestId('theme-preview')).toHaveAttribute(
    'style',
    /--sys-primary:\s*#ff8800/,
  );
  expect(await cssVar(page, '--sys-primary')).toBe('#4cc2ff');

  // Unreadable text is refused, with the reason.
  await dialog.getByLabel('Текст', { exact: true }).fill('#121a31');
  await expect(dialog.getByTestId('theme-problems')).toContainText('Текст почти не виден');
  await expect(dialog.getByRole('button', { name: 'Сохранить и применить' })).toBeDisabled();
  await dialog.getByLabel('Текст', { exact: true }).fill('#e6ecff');
  await expect(dialog.getByTestId('theme-problems')).toHaveCount(0);
  await dialog.getByLabel('Скругление').fill('4');
  await dialog.getByRole('button', { name: 'Сохранить и применить' }).click();
  await expect(dialog).toBeHidden();

  await expect(page.locator('html')).toHaveAttribute('data-theme', /^custom-/);
  expect(await cssVar(page, '--sys-primary')).toBe('#ff8800');
  expect(await cssVar(page, '--sys-radius')).toBe('4px');
  await expect(page.getByRole('radio', { name: 'Моя ночь' })).toBeChecked();
  await page.reload();
  await expect.poll(() => cssVar(page, '--sys-primary')).toBe('#ff8800');
  await expectNoHorizontalOverflow(page, 'settings with an own theme');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Скачать тему «Моя ночь»' }).click(),
  ]);
  const file = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(file).toMatchObject({ format: 'system-theme', theme: { name: 'Моя ночь' } });
  expect(file.theme.colors.primary).toBe('#ff8800');

  // Deleting the active theme falls back to the default look.
  await page.getByRole('button', { name: 'Удалить тему «Моя ночь»' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'system-blue');
  await expect(page.getByTestId('custom-themes')).toHaveCount(0);

  // A theme file is someone else's data: a good one is added, a crafted one is refused.
  const picker = page.getByLabel('Импорт темы');
  await picker.setInputFiles({
    name: 'theme.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...file, theme: { ...file.theme, name: 'Из файла' } })),
  });
  await expect(page.getByTestId('custom-themes')).toContainText('Из файла');
  const crafted = {
    ...file,
    theme: {
      ...file.theme,
      name: 'Ловушка',
      colors: { ...file.theme.colors, primary: 'red; background: url(https://example.com/x)' },
    },
  };
  await picker.setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(crafted)),
  });
  await expect(page.getByTestId('toast').filter({ hasText: 'Файл не подошёл' })).toBeVisible();
  await expect(page.getByTestId('custom-themes')).not.toContainText('Ловушка');
  expect(problems).toEqual([]);
});

test('home screen blocks can be reordered and hidden; bosses appear there', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);
  const order = () =>
    page
      .locator('[data-widget]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-widget')));
  expect(await order()).toEqual([
    'today',
    'bosses',
    'challenges',
    'campaigns',
    'goals',
    'stats',
    'recent',
  ]);

  await page.getByRole('button', { name: 'Настроить главную' }).click();
  const editor = page.getByTestId('dashboard-editor');
  await editor.getByRole('button', { name: 'Скрыть «Выполнено квестов»' }).click();
  await editor.getByRole('button', { name: 'Поднять «Последние начисления» выше' }).click();
  await editor.getByRole('button', { name: 'Поднять «Последние начисления» выше' }).click();
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(editor).toHaveCount(0);
  expect(await order()).toEqual(['today', 'bosses', 'challenges', 'campaigns', 'recent', 'goals']);
  await expect(page.locator('[data-widget="stats"]')).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId('player-name')).toBeVisible();
  expect(await order()).toEqual(['today', 'bosses', 'challenges', 'campaigns', 'recent', 'goals']);

  // Hiding "today" lets the other blocks use the full width.
  await page.getByRole('button', { name: 'Настроить главную' }).click();
  await editor.getByRole('button', { name: 'Скрыть «Сегодня»' }).click();
  await expect(page.getByTestId('today-quests')).toHaveCount(0);
  await editor.getByRole('button', { name: 'Показать «Сегодня»' }).click();
  await editor.getByRole('button', { name: 'Показать «Выполнено квестов»' }).click();
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page.locator('[data-widget="stats"]')).toContainText('Выполнено квестов');

  // A boss that is still standing shows up on the home screen.
  await expect(page.getByTestId('dashboard-bosses')).toHaveCount(0);
  await page.goto('/#/bosses');
  await page.getByRole('button', { name: 'Новый босс' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Имя босса').fill('Пробный IELTS');
  await dialog.getByLabel('Здоровье').fill('300');
  await dialog.getByRole('button', { name: 'Создать босса' }).click();
  await expect(dialog).toBeHidden();
  await page.goto('/#/');
  await expect(page.getByTestId('dashboard-bosses')).toContainText('Пробный IELTS');
  await expect(page.getByTestId('dashboard-bosses')).toContainText('300 / 300');
  await expectNoHorizontalOverflow(page, 'home screen');
  expect(problems).toEqual([]);
});

test('the backdrop answers the mouse, rests when it is still and can be turned off', async ({
  page,
}, testInfo) => {
  await startFresh(page);
  const canvas = page.getByTestId('holo-backdrop');
  await expect(canvas).toHaveCount(1);
  const painted = () =>
    canvas.evaluate((node) => {
      const element = node as HTMLCanvasElement;
      const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height);
      for (let index = 3; index < data.length; index += 4) if (data[index] !== 0) return true;
      return false;
    });
  expect(await painted()).toBe(false);

  if (testInfo.project.name === 'desktop') {
    await page.mouse.move(400, 300);
    await page.mouse.move(420, 320);
    await expect.poll(painted).toBe(true);
    // No movement: the glow fades and the drawing stops.
    await expect.poll(painted, { timeout: 5000 }).toBe(false);
  }

  await page.goto('/#/settings');
  await page.getByLabel('Фон').selectOption('off');
  await expect(page.locator('html')).toHaveAttribute('data-backdrop', 'off');
  await expect(canvas).toHaveCount(0);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-backdrop', 'off');
  await expect(canvas).toHaveCount(0);

  // Without animations there is nothing to animate either.
  await page.getByLabel('Фон').selectOption('interactive');
  await expect(canvas).toHaveCount(1);
  await page.getByLabel('Анимации').selectOption('off');
  await expect(canvas).toHaveCount(0);
});
