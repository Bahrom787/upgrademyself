import { expect, test } from '@playwright/test';
import { createQuest, startFresh, watchConsole } from './helpers';

test.use({ serviceWorkers: 'allow' });

test('the app is installable and works without a network after the first visit', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await startFresh(page);

  // Installability: a manifest with icons that really exist.
  const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await page.request.get(new URL(manifestUrl!, page.url()).href)).json();
  expect(manifest).toMatchObject({ short_name: 'SYSTEM', display: 'standalone', start_url: './' });
  for (const icon of manifest.icons as { src: string; sizes: string }[]) {
    const response = await page.request.get(
      new URL(icon.src, new URL(manifestUrl!, page.url())).href,
    );
    expect(response.ok(), icon.src).toBe(true);
    expect(response.headers()['content-type']).toContain('image/png');
  }
  expect(
    (manifest.icons as { purpose: string }[]).some((icon) => icon.purpose === 'maskable'),
  ).toBe(true);

  await page.goto('/#/settings');
  await expect(page.getByTestId('offline-status')).toContainText('Готово к работе без сети');
  // The worker controls the page and has stored the files.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const stored = await page.evaluate(async () => {
    const keys = (await caches.keys()).filter((key) => key.startsWith('system-'));
    const entries = await (await caches.open(keys[0]!)).keys();
    return { caches: keys.length, files: entries.length };
  });
  expect(stored.caches).toBe(1);
  expect(stored.files).toBeGreaterThan(30);

  await createQuest(page, { title: 'Квест до отключения', xp: 80 });

  // No network at all from here on.
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByTestId('quest-card').filter({ hasText: 'Квест до отключения' }),
  ).toBeVisible();

  // Screens that were never opened online load from the stored files.
  for (const [path, heading] of [
    ['/#/analytics', 'Аналитика'],
    ['/#/calendar', 'Календарь'],
    ['/#/skills', 'Дерево навыков'],
    ['/#/knowledge', 'База знаний'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
  }

  // Work done offline is saved and survives a restart, still offline.
  await createQuest(page, { title: 'Квест без сети', xp: 60 });
  await page
    .getByTestId('quest-card')
    .filter({ hasText: 'Квест без сети' })
    .getByRole('button', { name: /^Завершить/ })
    .click();
  await expect(page.getByTestId('toast').filter({ hasText: 'QUEST COMPLETED' })).toBeVisible();
  await page.reload();
  await page.goto('/#/');
  await expect(page.getByTestId('xp-into-level')).toHaveText('60');

  await context.setOffline(false);
  expect(problems).toEqual([]);
});

test('a backup made on one device opens on another', async ({ browser }, testInfo) => {
  // Two separate browser profiles stand in for two devices.
  const first = await browser.newContext();
  const source = await first.newPage();
  await startFresh(source);
  await createQuest(source, { title: 'Квест с первого устройства', xp: 90 });
  await source
    .getByTestId('quest-card')
    .filter({ hasText: 'Квест с первого устройства' })
    .getByRole('button', { name: /^Завершить/ })
    .click();
  await expect(source.getByTestId('toast').filter({ hasText: 'QUEST COMPLETED' })).toBeVisible();
  await source.goto('/#/settings');
  const [download] = await Promise.all([
    source.waitForEvent('download'),
    source.getByRole('button', { name: 'Сохранить резервную копию' }).click(),
  ]);
  // Downloads vanish with their browser profile, so the file is carried over by hand.
  const file = testInfo.outputPath('backup.json');
  await download.saveAs(file);
  await first.close();

  const second = await browser.newContext();
  const target = await second.newPage();
  await startFresh(target);
  await target.goto('/#/settings');
  await target.getByTestId('import-file').setInputFiles(file);
  const dialog = target.getByRole('dialog');
  await expect(dialog).toContainText('Заменить текущие данные?');
  const safetyCopy = target.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Заменить данные' }).click();
  await safetyCopy;
  await target.goto('/#/');
  await expect(target.getByTestId('xp-into-level')).toHaveText('90');
  // 13 credits for the quest and 10 for the achievement earned on the first device.
  await expect(target.getByTestId('credits')).toHaveText('23');
  await target.goto('/#/achievements');
  await expect(target.getByTestId('achievements-count')).toContainText('Получено 1 из');
  await second.close();
});
