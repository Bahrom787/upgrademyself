# Структура данных

Версия схемы: **1**. Хранилище: IndexedDB (база `system-personal-evolution`) через
`StorageAdapter`. Схемы записей — Zod-схемы в `packages/core/src/model.ts`; они же проверяют
импортируемые копии. Индексы описаны один раз в `packages/core/src/ports.ts` (`TABLE_SPECS`)
и используются всеми адаптерами.

## Таблицы

| Таблица                | Назначение                          | Индексы                      | Уникальные индексы |
| ---------------------- | ----------------------------------- | ---------------------------- | ------------------ |
| `characters`           | Персонаж (одна запись, id `player`) | —                            | —                  |
| `classes`              | Классы: встроенные и свои           | —                            | —                  |
| `quests`               | Квесты                              | `status`, `type`             | —                  |
| `questCompletions`     | Завершения квестов                  | `questId`, `xpTransactionId` | `activeKey`        |
| `xpTransactions`       | Журнал опыта                        | `createdAt`                  | `idempotencyKey`   |
| `currencyTransactions` | Журнал System Credits               | `createdAt`                  | `idempotencyKey`   |
| `settings`             | Настройки (одна запись, id `app`)   | —                            | —                  |

Идентификаторы — UUID v4. Даты — ISO 8601 в UTC.

## Инварианты

1. `characters.totalXp` = сумма `xpTransactions.amount`; `characters.credits` = сумма
   `currencyTransactions.amount`. Поля — кэш; при импорте пересчитываются.
2. Начисление с уже существующим `idempotencyKey` не выполняется.
3. Отмена — запись с `sourceKind: 'reversal'`, отрицательной суммой и ссылкой `reversesId`;
   у исходной записи заполняется `reversedById`. Отменить отмену нельзя.
4. `questCompletions.activeKey` = `questId:period`, пока завершение действует, и
   `undone:<id>` после отмены. Поэтому на один период квеста — не больше одного действующего
   завершения.
5. Статус `completed` у квеста ставит только `completeQuest()`, снимает — `undoCompletion()`.
6. Основной класс персонажа всегда входит в список выбранных классов.

## Связанные записи при удалении

- Удаление квеста удаляет его `questCompletions`. Записи журналов остаются: заработанное не
  отнимается, а название квеста сохранено в поле `note`.
- Удаление своего класса снимает его с персонажа и с квестов. Записи журнала сохраняют
  `classId` для истории.

## Миграции

`packages/storage/src/indexeddb.ts`, массив `MIGRATIONS`. Чтобы изменить схему, добавьте
новую версию — выпущенные версии не редактируются. Dexie применяет версии по порядку при
открытии базы. Перед рискованной миграцией сохраните резервную копию.

## Резервная копия

```jsonc
{
  "format": "system-personal-evolution",
  "schemaVersion": 1,
  "exportedAt": "2026-12-22T10:00:00.000Z",
  "checksum": "<SHA-256 канонического JSON таблиц>",
  "tables": { "characters": [], "classes": [], "quests": [], "…": [] },
}
```

Импорт: проверка формата → версия не новее текущей → каждая запись по схеме → контрольная
сумма → замена всех данных одной транзакцией → пересчёт кэшей. При ошибке на любом шаге
данные не меняются.

## Запланированные сущности

`skills`, `skill_progress`, `quest_templates`, `campaigns`, `campaign_chapters`, `milestones`,
`goals`, `habits`, `habit_completions`, `achievements`, `achievement_unlocks`, `items`,
`inventory`, `challenges`, `calendar_events`, `focus_sessions`, `projects`, `project_tasks`,
`books`, `reading_sessions`, `notes`, `journal_entries`, `ai_providers`, `ai_conversations`,
`ai_messages`, `notifications`, `themes`, `dashboard_layouts`, `sync_metadata` — добавляются
миграциями вместе с модулями ([ROADMAP.md](../ROADMAP.md)).
