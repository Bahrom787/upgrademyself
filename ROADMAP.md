# Дорожная карта

Статусы: ✅ сделано и проверено · 🟡 частично · ⬜ не начато.
«Сделано» означает: реализовано, покрыто тестами и проверено в реальном браузере.

## Phase 0 — Planning ✅

- ✅ Изучено ТЗ, зафиксированы архитектура и отклонения от него ([ARCHITECTURE.md](ARCHITECTURE.md))
- ✅ Проверены версии, лицензии и совместимость зависимостей
- ✅ Дизайн-система ([DESIGN_SYSTEM.md](DESIGN_SYSTEM.md))
- ✅ Критерии приёмки — автоматические тесты ([docs/TESTING.md](docs/TESTING.md))

## Phase 1 — Foundation ✅

- ✅ Монорепозиторий, строгий TypeScript, ESLint, Prettier, CI
- ✅ Навигация по 23 разделам: боковое меню (сворачивание, порядок, скрытие), нижняя навигация
- ✅ Локальная база: единый Storage Adapter, IndexedDB, миграции, атомарные транзакции
- ✅ Дизайн-система и 11 тем
- ✅ Профиль персонажа
- ✅ Локализация ru / en / uz
- ✅ Онбординг (4 шага из 12; остальные шаги зависят от ещё не созданных модулей)
- ✅ Резервная копия, восстановление, полное удаление данных

## Phase 2 — RPG Core 🟡

- ✅ XP Engine: настраиваемая формула, журнал, идемпотентность, отмена, несколько уровней сразу
- ✅ Level System, анимация и звук Level Up
- ✅ Rank System (E–SSS)
- ✅ Class System: несколько классов, основной, собственные, уровни классов
- ✅ Quest Engine: CRUD, типы, сложность, статусы, подзадачи, повторения, отмена завершения, список и доска
- ⬜ Quest Engine: шаблоны, массовое редактирование, история изменений, напоминания, вложения, календарный вид
- ⬜ Skill Tree (React Flow): узлы, связи, уровни навыков, список, импорт/экспорт
- ⬜ Редактор рангов и собственных характеристик
- ⬜ Трата очков навыков (появится вместе с деревом навыков)

## Phase 3 — Life Management ⬜

Calendar · Habits · Goals · Campaigns (включая ROAD TO CHINA) · Focus Mode · Journal ·
Library · Projects (+ GitHub в режиме чтения) · Knowledge Base · Recovery Mode

## Phase 4 — SYSTEM AI ⬜

AI Provider Layer (LM Studio, Ollama, OpenRouter, OpenAI-совместимые) · чат со streaming ·
генерация квестов · планирование · управление контекстом и памятью · изменения только
через предложение с подтверждением

## Phase 5 — Advanced RPG Features ⬜

Inventory · Reward Shop · Boss Battles · Challenges · Achievements · Analytics ·
Notification Center

## Phase 6 — Customization 🟡

- ✅ Theme Engine: 11 готовых тем, переключение без перезапуска
- ✅ Отключение анимаций и звука, учёт системной настройки reduced motion
- ⬜ Редактор тем, импорт/экспорт тем, Custom Theme
- ⬜ Dashboard Editor: drag-and-drop, размеры, шаблоны, отдельные layouts для телефона
- ⬜ Command Palette (Ctrl/Cmd+K), настраиваемые горячие клавиши
- ⬜ Перетаскивание разделов меню мышью (сейчас — кнопками, доступно с клавиатуры)

## Phase 7 — Cross-Platform ⬜

- 🟡 Web: работает; адаптирован от 320 до 3840 px
- ⬜ PWA (service worker, установка, работа без сети после первого открытия)
- ⬜ Windows / macOS / Linux (Tauri): трей, глобальные шорткаты, нативные уведомления
- ⬜ iOS / Android (Capacitor)

## Phase 8 — Data and Security 🟡

- ✅ Backup / Restore / Export / Import (JSON, контрольная сумма SHA-256, предпросмотр)
- ✅ Content Security Policy, валидация всех импортируемых данных
- ⬜ Автоматические копии по расписанию, несколько версий, шифрование копий
- ⬜ Синхронизация между устройствами
- ⬜ Блокировка приложения
- ⬜ Формальный Security / Privacy Audit

## Phase 9 — Quality Assurance 🟡

- ✅ Unit- и интеграционные тесты ядра и хранилища
- ✅ E2E в реальном Chrome, все заявленные ширины экрана
- ⬜ React Testing Library для компонентов, Magnitude, визуальные регрессии
- ⬜ Проверка в Firefox и Safari, на реальных телефонах

## Phase 10 — Release ⬜

Установщики, проверка установщиков, RELEASE_CHECKLIST, стабильная 1.0

## Phase 11 — Future Expansion ⬜

Apple Watch и Wear OS (нужны отдельные нативные проекты, SDK и устройства), новые интеграции
