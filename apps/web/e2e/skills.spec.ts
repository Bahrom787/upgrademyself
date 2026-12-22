import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { fillQuest, startFresh, watchConsole } from './helpers';

async function addStarterSet(page: Page): Promise<void> {
  await page.goto('/#/skills');
  await page.getByRole('button', { name: 'Стартовый набор' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить навыки' }).click();
  await expect(page.getByTestId('skill-map')).toBeVisible();
}

async function createSkill(page: Page, name: string, requires?: string): Promise<void> {
  await page.goto('/#/skills');
  await page.getByRole('button', { name: 'Новый навык' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Название').fill(name);
  if (requires) await dialog.getByRole('checkbox', { name: requires }).check();
  await dialog.getByRole('button', { name: 'Создать навык' }).click();
  await expect(dialog).toBeHidden();
}

const openList = (page: Page) => page.getByRole('button', { name: 'Список' }).click();

test('the starter set fills the map; search and the list view work', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await page.goto('/#/skills');
  await expect(page.locator('#main')).toContainText('Навыков пока нет');

  await addStarterSet(page);
  await expect(page.getByTestId('toast').filter({ hasText: 'Добавлено 50 навыков' })).toBeVisible();
  await expect(page.locator('#main')).toContainText('Навыков: 50, в развитии: 0.');
  await expect(page.getByTestId('skill-node')).toHaveCount(50);
  // HTML has no requirements; CSS waits for HTML.
  await expect(page.locator('[data-skill="HTML"]')).toHaveAttribute('data-state', 'available');
  await expect(page.locator('[data-skill="CSS"]')).toHaveAttribute('data-state', 'locked');

  await openList(page);
  const list = page.getByTestId('skill-list');
  await expect(list.getByRole('heading', { name: /Программирование/ })).toBeVisible();
  await page.getByPlaceholder('Поиск навыка').fill('ielts');
  await expect(list.getByRole('button')).toHaveCount(4);

  // Adding the set again changes nothing.
  await page.getByRole('button', { name: 'Стартовый набор' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить навыки' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Добавлено 0 навыков' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('a quest trains its skill: XP, level-up, history, unlocking, undo', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await createSkill(page, 'Python');
  await createSkill(page, 'Machine Learning', 'Python');

  await openList(page);
  const list = page.getByTestId('skill-list');
  await expect(list.getByRole('button', { name: /Machine Learning/ })).toContainText('Закрыт');

  // Create a quest straight from the skill window: the skill is pre-linked.
  await list.getByRole('button', { name: /Python/ }).click();
  await page.getByTestId('skill-detail').getByRole('button', { name: 'Квест для навыка' }).click();
  await expect(page.getByTestId('quest-skills')).toContainText('Python');
  await fillQuest(page, { title: 'Курс Python: модуль 1', xp: 150 });

  await page.goto('/#/quests');
  const card = page.getByTestId('quest-card').filter({ hasText: 'Курс Python: модуль 1' });
  await expect(card).toContainText('Python');
  await card.getByRole('button', { name: /^Завершить/ }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'SKILL UP' })).toContainText(
    'Python — уровень 1',
  );

  // Character XP and skill XP are both exact.
  await page.goto('/#/');
  await expect(page.getByTestId('xp-into-level')).toHaveText('150');
  await page.goto('/#/skills');
  await openList(page);
  await expect(list.getByRole('button', { name: /Python/ })).toContainText('50 / 246 XP');
  await expect(list.getByRole('button', { name: /Machine Learning/ })).toContainText('Доступен');

  await list.getByRole('button', { name: /Python/ }).click();
  const detail = page.getByTestId('skill-detail');
  await expect(detail).toContainText('Уровень 1');
  await expect(detail.getByTestId('skill-history')).toContainText('Курс Python: модуль 1');
  await expect(detail.getByTestId('skill-history')).toContainText('+150');
  await page.keyboard.press('Escape');

  // Undoing the quest takes the skill XP back and locks the dependent skill again.
  await page.goto('/#/profile');
  await page
    .getByRole('button', { name: 'Отменить начисление за «Курс Python: модуль 1»' })
    .click();
  await page.goto('/#/skills');
  await openList(page);
  await expect(list.getByRole('button', { name: /Python/ })).toContainText('0 / 100 XP');
  await expect(list.getByRole('button', { name: /Machine Learning/ })).toContainText('Закрыт');
  expect(problems).toEqual([]);
});

test('skills can be edited, linked without loops, and deleted', async ({ page }) => {
  await startFresh(page);
  await createSkill(page, 'Алгебра');
  await createSkill(page, 'SAT Math', 'Алгебра');
  await openList(page);
  const list = page.getByTestId('skill-list');

  // A loop (Алгебра requires SAT Math) is refused.
  await list.getByRole('button', { name: /Алгебра/ }).click();
  await page.getByRole('button', { name: 'Изменить' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('checkbox', { name: 'SAT Math' }).check();
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Связь не создана' })).toBeVisible();
  await dialog.getByRole('checkbox', { name: 'SAT Math' }).uncheck();
  await dialog.getByLabel('Название').fill('Алгебра 9 класс');
  await dialog.getByLabel('Категория').fill('Школа');
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog).toBeHidden();
  await expect(list.getByRole('heading', { name: /Школа/ })).toBeVisible();

  await list.getByRole('button', { name: /Алгебра 9 класс/ }).click();
  await page.getByRole('button', { name: 'Удалить' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить' }).click();
  await expect(list.getByRole('button', { name: /Алгебра/ })).toHaveCount(0);
  // Its dependant is no longer locked.
  await expect(list.getByRole('button', { name: /SAT Math/ })).toContainText('Доступен');
});

test('the map keeps dragged positions and exports a tree that imports elsewhere', async ({
  page,
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'mouse dragging is a desktop interaction');
  await startFresh(page);
  await createSkill(page, 'Git');
  await createSkill(page, 'GitHub', 'Git');

  const git = page.locator('[data-skill="Git"]');
  const hub = page.locator('[data-skill="GitHub"]');
  await expect(git).toBeVisible();
  const gap = async (): Promise<number> => {
    const [a, b] = await Promise.all([git.boundingBox(), hub.boundingBox()]);
    return Math.round(Math.hypot(a!.x - b!.x, a!.y - b!.y));
  };
  const before = await gap();

  const box = (await hub.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 260, box.y + box.height / 2 + 40, { steps: 12 });
  await page.mouse.up();
  await expect.poll(gap).toBeGreaterThan(before + 60);
  // Dragging must not open the skill window.
  await expect(page.getByTestId('skill-detail')).toBeHidden();

  const dragged = await gap();
  await page.reload();
  await expect(git).toBeVisible();
  // fitView rescales the map, so compare the shape, not pixels: still clearly further apart.
  await expect.poll(gap).toBeGreaterThan(before + 30);
  expect(dragged).toBeGreaterThan(before);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Сохранить дерево в файл' }).click();
  const path = await (await download).path();
  expect(JSON.parse(readFileSync(path, 'utf8')).skills).toHaveLength(2);

  // A second, empty profile imports the same tree.
  const other = await (await browser.newContext()).newPage();
  await other.goto('/');
  await other.getByRole('button', { name: 'Пропустить настройку' }).click();
  await other.goto('/#/skills');
  await other.getByTestId('skill-import-file').setInputFiles(path);
  await expect(other.getByTestId('toast').filter({ hasText: 'Добавлено 2 навыка' })).toBeVisible();
  await expect(other.getByTestId('skill-node')).toHaveCount(2);
  await other.getByTestId('skill-import-file').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"hello":"world"}'),
  });
  await expect(other.getByRole('alert')).toHaveText('Это не файл дерева навыков SYSTEM.');
});

test('class XP unlocks a title that can be worn', async ({ page }) => {
  await startFresh(page);
  await page.goto('/#/profile');
  await page.getByRole('button', { name: 'Developer', exact: true }).click();
  await expect(page.getByTestId('class-progress')).toContainText('Developer');

  await page.goto('/#/quests');
  await page.getByRole('button', { name: 'Новый квест' }).first().click();
  await page.getByRole('dialog').getByLabel('Класс').selectOption({ label: 'Developer' });
  await fillQuest(page, { title: 'Релиз SYSTEM 0.2', xp: 600 });
  await page.getByRole('button', { name: /^Завершить/ }).click();
  await expect(page.getByTestId('toast').first()).toBeVisible();

  await page.goto('/#/profile');
  const progress = page.getByTestId('class-progress');
  await expect(progress).toContainText('Ур. 2');
  await progress.getByRole('button', { name: 'Developer: новичок' }).click();
  await page.goto('/#/');
  await expect(page.locator('#main')).toContainText('Developer: новичок · Developer · Уровень 1');
});

test('a database created by version 0.1.0 is upgraded in place', async ({ page }) => {
  const problems = watchConsole(page);
  // Build the version-1 database exactly as 0.1.0 did, before the app ever runs.
  await page.route('**/blank.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><link rel="icon" href="data:," /><title>blank</title>',
    }),
  );
  await page.goto('/blank.html');
  await page.evaluate(async () => {
    const iso = '2026-12-01T10:00:00.000Z';
    const stores: Record<string, { indexes: string[]; unique: string[] }> = {
      characters: { indexes: [], unique: [] },
      classes: { indexes: [], unique: [] },
      quests: { indexes: ['status', 'type'], unique: [] },
      questCompletions: { indexes: ['questId', 'xpTransactionId'], unique: ['activeKey'] },
      xpTransactions: { indexes: ['createdAt'], unique: ['idempotencyKey'] },
      currencyTransactions: { indexes: ['createdAt'], unique: ['idempotencyKey'] },
      settings: { indexes: [], unique: [] },
    };
    const quest = {
      description: '',
      category: 'SAT',
      type: 'learning',
      difficulty: 'normal',
      priority: 'medium',
      xpReward: 80,
      creditReward: 16,
      attribute: 'logic',
      classId: null,
      subtasks: [],
      tags: [],
      notes: '',
      deadline: null,
      estimateMinutes: 60,
      recurrence: 'none',
      lastCompletedPeriod: null,
      createdAt: iso,
      updatedAt: iso,
    };
    const records: Record<string, object[]> = {
      characters: [
        {
          id: 'player',
          name: 'Bahrom',
          nickname: '',
          avatarId: 'sigil-2',
          title: '',
          primaryClassId: null,
          classIds: [],
          totalXp: 80,
          credits: 16,
          skillPointsSpent: 0,
          createdAt: iso,
          updatedAt: iso,
        },
      ],
      settings: [
        {
          id: 'app',
          onboardingCompleted: true,
          language: 'ru',
          timeZone: 'Asia/Tashkent',
          themeId: 'aurora',
          motion: 'off',
          sound: { enabled: false, volume: 0.4 },
          sidebar: { collapsed: false, order: [], hidden: [] },
          progression: { xpBase: 1000, xpExponent: 1.35, skillPointsPerLevel: 1 },
          updatedAt: iso,
        },
      ],
      quests: [
        {
          ...quest,
          id: 'q-done',
          title: 'Старый завершённый квест',
          status: 'completed',
          completedAt: iso,
        },
        {
          ...quest,
          id: 'q-open',
          title: 'Старый открытый квест',
          status: 'available',
          completedAt: null,
        },
      ],
      questCompletions: [
        {
          id: 'c1',
          questId: 'q-done',
          periodKey: 'once',
          activeKey: 'q-done:once',
          xpTransactionId: 'x1',
          currencyTransactionId: 'm1',
          statusBefore: 'available',
          completedAt: iso,
          undoneAt: null,
        },
      ],
      xpTransactions: [
        {
          id: 'x1',
          amount: 80,
          sourceKind: 'quest',
          sourceId: 'q-done',
          idempotencyKey: 'quest-completion:c1',
          attribute: 'logic',
          classId: null,
          reversesId: null,
          reversedById: null,
          note: 'Старый завершённый квест',
          createdAt: iso,
        },
      ],
      currencyTransactions: [
        {
          id: 'm1',
          amount: 16,
          sourceKind: 'quest',
          sourceId: 'q-done',
          idempotencyKey: 'quest-completion:c1',
          reversesId: null,
          reversedById: null,
          note: 'Старый завершённый квест',
          createdAt: iso,
        },
      ],
    };
    await new Promise<void>((resolve, reject) => {
      // Dexie stores schema version N as IndexedDB version N × 10.
      const request = indexedDB.open('system-personal-evolution', 10);
      request.onupgradeneeded = () => {
        for (const [name, spec] of Object.entries(stores)) {
          const store = request.result.createObjectStore(name, { keyPath: 'id' });
          for (const index of spec.indexes) store.createIndex(index, index);
          for (const index of spec.unique) store.createIndex(index, index, { unique: true });
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(Object.keys(records), 'readwrite');
        for (const [name, rows] of Object.entries(records)) {
          for (const row of rows) tx.objectStore(name).put(row);
        }
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
    });
  });

  // The new version opens it: no onboarding, nothing lost, old settings applied.
  await page.goto('/');
  await expect(page.getByTestId('player-name')).toHaveText('Bahrom');
  await expect(page.getByTestId('xp-into-level')).toHaveText('80');
  // 16 from the old ledger plus 10 for "First Quest": work done before achievements
  // existed is counted on the first launch of the new version.
  await expect(page.getByTestId('credits')).toHaveText('26');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'aurora');

  // Old quests work with the new skill engine.
  await createSkill(page, 'SAT Math');
  await page.goto('/#/quests');
  await page.getByRole('button', { name: 'Редактировать «Старый открытый квест»' }).click();
  await page.getByRole('dialog').getByLabel('Навыки').selectOption({ label: 'SAT Math' });
  await page.getByRole('dialog').getByRole('button', { name: 'Сохранить' }).click();
  await page.getByRole('button', { name: 'Завершить «Старый открытый квест»' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'QUEST COMPLETED' })).toBeVisible();

  await page.goto('/#/');
  await expect(page.getByTestId('xp-into-level')).toHaveText('160');
  // The old completion can still be undone.
  await page.goto('/#/profile');
  await page
    .getByRole('button', { name: 'Отменить начисление за «Старый завершённый квест»' })
    .click();
  await page.goto('/#/');
  await expect(page.getByTestId('xp-into-level')).toHaveText('80');
  expect(problems).toEqual([]);
});

test('phone: the skill list opens details and the map is usable', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'phone-only');
  await startFresh(page);
  await addStarterSet(page);
  await expect(page.getByTestId('skill-node').first()).toBeVisible();
  await openList(page);
  await page
    .getByTestId('skill-list')
    .getByRole('button', { name: /Shotokan/ })
    .tap();
  await expect(page.getByTestId('skill-detail')).toContainText('Каратэ');
});
