# Руководство разработчика

## Требования

Node.js 22+, pnpm 10+.

## Команды

| Команда                        | Что делает                                           |
| ------------------------------ | ---------------------------------------------------- |
| `pnpm dev`                     | Dev-сервер (http://localhost:5173)                   |
| `pnpm build`                   | Проверка типов и production-сборка в `apps/web/dist` |
| `pnpm preview`                 | Раздача сборки (http://localhost:4173)               |
| `pnpm typecheck`               | `tsc` во всех пакетах                                |
| `pnpm lint`                    | ESLint                                               |
| `pnpm format` / `format:check` | Prettier                                             |
| `pnpm test`                    | Unit- и интеграционные тесты                         |
| `pnpm test:e2e`                | Playwright                                           |
| `pnpm check`                   | typecheck + lint + test                              |

## Устройство

```
packages/core/src
  model.ts            Zod-схемы и типы всех сущностей
  ports.ts            StorageAdapter, описание индексов, версия схемы
  time.ts             ключи периодов (день / ISO-неделя / месяц) в часовом поясе
  settings.ts         настройки
  character.ts        профиль и классы
  backup.ts           резервные копии
  progression/        xp.ts · ranks.ts · ledger.ts · stats.ts
  quests/             rewards.ts · service.ts
  ai/                 провайдеры, контекст, предложения и диалоги SYSTEM AI
  ai-core/            копия общей библиотеки ИИ, здесь не правится
  storage/memory.ts   MemoryStorage
  testing/contract.ts контрактные тесты адаптеров

packages/storage/src
  indexeddb.ts        IndexedDbStorage, MIGRATIONS
  open.ts             openStorage() с аварийным переходом в память

apps/web/src
  app/                App, маршруты, реестр разделов, сервисы
  data/               queries (чтение), actions (изменения), ui-store, format
  features/           dashboard · profile · quests · settings · onboarding · locked
  shell/              Sidebar, MobileNav, Shell
  theme/              темы
  ui/                 примитивы интерфейса
  i18n/               ru / en / uz
```

Пакеты подключаются исходниками (`exports` → `src/index.ts`), отдельной сборки пакетов нет.

## Правила

1. **Логика — в `core`.** Компонент не считает опыт и не решает, можно ли завершить квест.
2. **Изменения — через `data/actions.ts`.** Действие вызывает ядро, обновляет запросы и даёт
   обратную связь. Компоненты не пишут в хранилище напрямую.
3. **Составное изменение — одна транзакция** `storage.transaction(...)`. Внутри неё
   ожидайте только методы `tx`.
4. **Новое поле или таблица** — схема в `model.ts`, индексы в `ports.ts`, новая версия в
   `MIGRATIONS`, тест. Выпущенные миграции не редактируются.
5. **Текст интерфейса** — только через `t()`. Ключ добавляется сразу в три файла локализации;
   тест `locales.test.ts` не пропустит расхождение.
6. **Цвета** — только токены (`bg-panel`, `text-muted`, `var(--sys-primary)`), никаких
   hex-значений в компонентах, кроме палитры рангов.
7. **Никаких заглушек.** Кнопка либо работает, либо её нет. Незавершённый раздел
   показывается как запланированный.
8. **Никаких штрафов.** Пропуски и отдых не отнимают опыт, уровень или ранг.

## Как добавить раздел

1. Движок и тесты — в `packages/core`.
2. Таблицы — миграцией.
3. Запросы и действия — в `apps/web/src/data`.
4. Экран — в `apps/web/src/features/<раздел>`; в `app/sections.ts` поставить `phase: null`,
   в `app/App.tsx` добавить маршрут.
5. E2E-сценарий и строки в `docs/TESTING.md`, `ROADMAP.md`, `CHANGELOG.md`.

## Общая библиотека ИИ

`packages/core/src/ai-core` — копия из репозитория `Bahrom787/ai-code-editor`, папка `ai-core/`.
Правьте её там, затем обновите копию из того репозитория:

```bash
node ai-core/tools/sync.mjs ts <путь к этому репозиторию>/packages/core/src/ai-core --imports none
```

Тест `packages/core/test/ai-core.test.ts` сравнивает файлы с `MANIFEST.json` и заметит правку на месте.

## E2E

Тесты идут по production-сборке, у каждого теста своя чистая база (новый контекст
браузера). Если `pnpm preview` уже запущен, Playwright использует его и **не пересобирает**
приложение — остановите сервер, чтобы тесты шли по свежей сборке.
