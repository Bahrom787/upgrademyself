import { expect, test, type Page } from '@playwright/test';
import { startFakeAiServer, type FakeAiServer } from './ai-server';
import { createQuest, startFresh, watchConsole } from './helpers';

let server: FakeAiServer;
test.beforeEach(async () => {
  server = await startFakeAiServer();
});
test.afterEach(async () => {
  await server.close();
});

const actionsBlock = (actions: unknown[]): string =>
  `\n\n\`\`\`system-actions\n${JSON.stringify({ actions })}\n\`\`\``;

async function connectLocalProvider(page: Page): Promise<void> {
  await page.goto('/#/ai');
  await page
    .getByTestId('ai-setup')
    .getByRole('button', { name: /LM Studio/ })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Адрес API').fill(server.baseUrl);
  await dialog.getByRole('button', { name: 'Проверить соединение' }).click();
  await expect(dialog.getByTestId('provider-check')).toContainText('Найдено 2 модели');
  // The model that is already loaded is taken, not whatever comes first.
  await expect(dialog.getByLabel('Модель')).toHaveValue('qwen/qwen3-coder-30b');
  await expect(dialog.getByTestId('model-facts')).toContainText('загружена');
  await expect(dialog.getByTestId('model-facts')).toContainText(/Контекст: 32\s768 токенов/);
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('ai-provider')).toContainText('локально');
}

const chatRequests = (): {
  model: string;
  stream: boolean;
  messages: { role: string; content: string }[];
}[] =>
  server.requests
    .filter((request) => request.path === '/v1/chat/completions')
    .map((request) => JSON.parse(request.body));

test('AI: a local model answers in a stream; its suggestions wait for approval', async ({
  page,
}) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await createQuest(page, { title: 'Решить 20 задач SAT Math', xp: 80 });

  // A private journal entry that must never reach the model.
  await page.goto('/#/journal');
  await page.getByRole('button', { name: 'Новая запись' }).click();
  await page
    .getByTestId('journal-form')
    .getByLabel('Запись', { exact: true })
    .fill('СЕКРЕТ-ДНЕВНИКА');
  await page.getByTestId('journal-form').getByRole('button', { name: 'Сохранить запись' }).click();
  await expect(page.getByTestId('journal-entry')).toHaveCount(1);

  await connectLocalProvider(page);

  server.answer =
    '<think>Пользователь устал, предложу немного.</think>Сегодня хватит **одного** дела.' +
    actionsBlock([
      {
        type: 'quest',
        title: 'Пробный тест SAT',
        difficulty: 'hard',
        estimateMinutes: 120,
        xp: 999999,
      },
      { type: 'grant_xp', amount: 5000 },
      { type: 'memory', text: 'Готовится к SAT' },
    ]);
  server.delay = 15;
  await page.getByLabel('Сообщение').fill('Что мне сделать сегодня?');
  await page.getByRole('button', { name: 'Отправить' }).click();

  const answer = page.getByTestId('ai-answer');
  await expect(answer).toContainText('Сегодня хватит одного дела.');
  await expect(answer.locator('strong')).toHaveText('одного');
  // Reasoning and the machine-readable block are not shown.
  await expect(answer).not.toContainText('Пользователь устал');
  await expect(answer).not.toContainText('system-actions');
  await expect(answer).toContainText('LM Studio · qwen/qwen3-coder-30b');
  await expect(page.getByTestId('ai-figures')).toContainText('токенов/с');

  // What was sent: the chosen data, the quest — and nothing from the journal.
  const [request] = chatRequests();
  expect(request?.model).toBe('qwen/qwen3-coder-30b');
  expect(request?.stream).toBe(true);
  expect(request?.messages[0]?.role).toBe('system');
  expect(request?.messages[0]?.content).toContain('Решить 20 задач SAT Math');
  expect(request?.messages.at(-1)).toEqual({ role: 'user', content: 'Что мне сделать сегодня?' });
  expect(JSON.stringify(server.requests)).not.toContain('СЕКРЕТ-ДНЕВНИКА');
  // A local server gets no credentials.
  expect(server.requests.every((item) => item.authorization === null)).toBe(true);

  // Two valid suggestions; the invented "grant_xp" is dropped. Nothing exists yet.
  const suggestions = page.getByTestId('ai-suggestion');
  await expect(suggestions).toHaveCount(2);
  await page.goto('/#/quests');
  await expect(page.getByTestId('quest-card')).toHaveCount(1);

  // Approve the quest: the reward is the app's (hard: 100–250), not the model's 999 999.
  await page.goto('/#/ai');
  await page
    .getByTestId('ai-conversations')
    .getByRole('button', { name: 'Что мне сделать сегодня?', exact: true })
    .click();
  const quest = suggestions.filter({ hasText: 'Пробный тест SAT' });
  await expect(quest).toContainText(/Сложный · (1\d\d|2[0-4]\d|250) XP/);
  await quest.getByRole('button', { name: 'Добавить' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Квест добавлен' })).toBeVisible();
  await expect(quest).toHaveAttribute('data-status', 'applied');
  await expect(quest.getByRole('button', { name: 'Добавить' })).toHaveCount(0);
  await suggestions
    .filter({ hasText: 'Готовится к SAT' })
    .getByRole('button', { name: 'Не нужно' })
    .click();
  await expect(suggestions.filter({ hasText: 'Готовится к SAT' })).toHaveAttribute(
    'data-status',
    'dismissed',
  );

  await page.goto('/#/quests');
  await expect(
    page.getByTestId('quest-card').filter({ hasText: 'Пробный тест SAT' }),
  ).toBeVisible();
  // No XP appeared out of thin air.
  await page.goto('/#/');
  await expect(page.locator('#main')).toContainText('0 / 1 000 XP');

  // The conversation survives a restart.
  await page.goto('/#/ai');
  await page.reload();
  await page
    .getByTestId('ai-conversations')
    .getByRole('button', { name: 'Что мне сделать сегодня?', exact: true })
    .click();
  await expect(page.getByTestId('ai-answer')).toContainText('Сегодня хватит одного дела.');
  await expect(page.getByTestId('ai-suggestion').first()).toHaveAttribute('data-status', 'applied');
  expect(problems).toEqual([]);
});

test('AI: the user decides what the model sees, and can keep notes for it', async ({ page }) => {
  const problems = watchConsole(page);
  await startFresh(page);
  await createQuest(page, { title: 'Эссе по истории', xp: 60 });
  await connectLocalProvider(page);

  await page.getByRole('button', { name: 'Что видит ИИ' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('ai-context-preview')).toContainText('Эссе по истории');
  await expect(dialog).toContainText('Дневник не передаётся никогда');
  await dialog.getByRole('checkbox', { name: 'Квесты' }).click();
  await expect(dialog.getByTestId('ai-context-preview')).not.toContainText('Эссе по истории');
  await dialog.getByLabel('Новая запись памяти').fill('Поступаю в Цинхуа');
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click();
  await expect(dialog.getByTestId('ai-memories')).toContainText('Поступаю в Цинхуа');
  await expect(dialog.getByTestId('ai-context-preview')).toContainText('Поступаю в Цинхуа');
  await page.keyboard.press('Escape');

  server.answer = 'Понял.';
  await page.getByRole('button', { name: 'Итоги дня' }).click();
  await expect(page.getByTestId('ai-answer')).toContainText('Понял.');
  const system = chatRequests()[0]?.messages[0]?.content ?? '';
  expect(system).not.toContain('Эссе по истории');
  expect(system).toContain('Поступаю в Цинхуа');
  expect(system).toContain('Answer in Russian');
  expect(problems).toEqual([]);
});

test('AI: stopping, a dead server and a wrong address are handled calmly', async ({ page }) => {
  await startFresh(page);
  await connectLocalProvider(page);

  // Stop in the middle of a long answer: the part that arrived is kept.
  server.answer = 'Начало ответа. '.repeat(200);
  server.delay = 40;
  await page.getByLabel('Сообщение').fill('Расскажи подробно');
  await page.getByRole('button', { name: 'Отправить' }).click();
  await expect(page.getByTestId('ai-streaming')).toContainText('Начало ответа.');
  await page.getByRole('button', { name: 'Остановить' }).click();
  const stopped = page.getByTestId('ai-answer').first();
  await expect(stopped).toContainText('Ответ остановлен.');
  await expect(stopped).toContainText('Начало ответа.');

  // The server goes away: a clear message, the text stays in the conversation.
  await server.close();
  await page.getByLabel('Сообщение').fill('Ты здесь?');
  await page.getByRole('button', { name: 'Отправить' }).click();
  await expect(page.getByTestId('ai-answer').last()).toContainText(
    'Не удалось связаться с сервером',
  );
  await expect(page.getByTestId('ai-user-message').last()).toHaveText('Ты здесь?');

  // Plain http to another machine is refused before anything is sent.
  await page.getByRole('button', { name: 'Провайдер', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Адрес API').fill('http://192.168.1.20:1234/v1');
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog).toContainText('нужен адрес с https://');
});

test('AI: an outside provider gets nothing until the user agrees', async ({ page }) => {
  const problems = watchConsole(page);
  const sent: { url: string; authorization: string | undefined }[] = [];
  await page.route('https://openrouter.ai/**', async (route) => {
    sent.push({
      url: route.request().url(),
      authorization: route.request().headers().authorization,
    });
    await route.fulfill({
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ choices: [{ delta: { content: 'Ответ из облака.' } }] })}\n\ndata: [DONE]\n\n`,
    });
  });
  await startFresh(page);
  await page.goto('/#/ai');
  await page
    .getByTestId('ai-setup')
    .getByRole('button', { name: /OpenRouter/ })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('уйдут на внешний сервер');
  await dialog.getByLabel('Ключ API').fill('e2e-test-key');
  await dialog.getByLabel('Модель').fill('qwen/qwen3-coder');
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('ai-provider')).toContainText('внешний сервер');

  await page.getByLabel('Сообщение').fill('Привет');
  await page.getByRole('button', { name: 'Отправить' }).click();
  const consent = page.getByTestId('ai-consent');
  await expect(consent).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('openrouter.ai');
  await page.getByRole('dialog').getByRole('button', { name: 'Отмена' }).click();
  expect(sent).toEqual([]);
  await expect(page.getByTestId('ai-user-message')).toHaveCount(0);

  await page.getByRole('button', { name: 'Отправить' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Согласен, отправить' }).click();
  await expect(page.getByTestId('ai-answer')).toContainText('Ответ из облака.');
  expect(sent).toEqual([
    { url: 'https://openrouter.ai/api/v1/chat/completions', authorization: 'Bearer e2e-test-key' },
  ]);

  // The key is not shown again and is not in the database.
  await page.getByRole('button', { name: 'Провайдер', exact: true }).click();
  await expect(page.getByRole('dialog').getByLabel('Ключ API')).toHaveValue('');
  await expect(page.getByRole('dialog')).toContainText('Ключ сохранён');
  const stored = await page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const request = indexedDB.open('system-personal-evolution');
        request.onerror = () => reject(new Error('cannot open the database'));
        request.onsuccess = () => {
          const database = request.result;
          const names = [...database.objectStoreNames];
          const tx = database.transaction(names);
          const all: unknown[] = [];
          let left = names.length;
          for (const name of names) {
            const read = tx.objectStore(name).getAll();
            read.onsuccess = () => {
              all.push(read.result);
              left -= 1;
              if (left === 0) resolve(JSON.stringify(all));
            };
          }
        };
      }),
  );
  expect(stored).not.toContain('e2e-test-key');
  expect(problems).toEqual([]);
});

test('AI: a running Magnitude is found and connected; a password is not sent', async ({ page }) => {
  await startFresh(page);
  const sent: string[] = [];
  // Only Magnitude answers at its usual address; LM Studio and Ollama are off.
  await page.route(/^http:\/\/127\.0\.0\.1:(1234|11434)\//, (route) => route.abort());
  await page.route('http://127.0.0.1:10100/**', async (route) => {
    const request = route.request();
    if (request.url().endsWith('/inference/v1/models')) {
      await route.fulfill({ json: { data: [{ id: 'qwen4-35b-a3b' }] } });
      return;
    }
    sent.push(request.postData() ?? '');
    await route.fulfill({
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ choices: [{ delta: { content: 'Готово.' } }] })}\n\ndata: [DONE]\n\n`,
    });
  });

  await page.goto('/#/ai');
  const setup = page.getByTestId('ai-setup');
  await setup.getByRole('button', { name: 'Найти на этом компьютере' }).click();
  await expect(page.getByTestId('ai-found')).toContainText('Нашлось');
  await expect(setup.getByRole('button', { name: /LM Studio/ })).not.toContainText('работает');
  await setup.getByRole('button', { name: /Magnitude.*работает/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Адрес API')).toHaveValue('http://127.0.0.1:10100/inference/v1');
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('ai-provider')).toContainText('локально');

  await page.getByLabel('Сообщение').fill('Запомни пароль: Xk29_vv81Lq');
  await page.getByRole('button', { name: 'Отправить' }).click();
  await expect(page.getByTestId('ai-answer')).toContainText('Готово.');
  await expect(page.getByTestId('ai-answer')).toContainText('Magnitude · qwen4-35b-a3b');
  await expect(page.getByTestId('ai-notice')).toContainText('похожее на пароль');
  expect(sent).toHaveLength(1);
  expect(sent[0]).not.toContain('Xk29_vv81Lq');
  // The user's own message stays as it was written.
  await expect(page.getByTestId('ai-user-message')).toHaveText('Запомни пароль: Xk29_vv81Lq');
});
