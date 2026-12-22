import {
  DIFFICULTIES,
  QUEST_TYPES,
  type Difficulty,
  type EditableStatus,
  type Quest,
  type QuestStatus,
  type QuestType,
} from '@system/core';
import { Columns3, LayoutTemplate, List, Plus, Search, Trash2 } from 'lucide-react';
import { useMemo, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { useActiveCompletions, useQuestTemplates, useQuests } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { useNow } from '@/data/use-now';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Input, Select } from '@/ui/Field';
import { EmptyState, PageHeader } from '@/ui/Panel';
import { QuestCard } from './QuestCard';
import { compareQuests } from './quest-view';

type Scope = 'active' | 'completed' | 'draft' | 'archived' | 'all';
type View = 'list' | 'board';

const BOARD_COLUMNS: QuestStatus[] = [
  'available',
  'in_progress',
  'paused',
  'postponed',
  'completed',
];

function inScope(quest: Quest, scope: Scope): boolean {
  switch (scope) {
    case 'active':
      return !['completed', 'draft', 'archived'].includes(quest.status);
    case 'completed':
      return quest.status === 'completed';
    case 'draft':
      return quest.status === 'draft';
    case 'archived':
      return quest.status === 'archived';
    case 'all':
      return true;
  }
}

export function QuestsPage() {
  const { t } = useTranslation();
  const quests = useQuests();
  const now = useNow();
  const completions = useActiveCompletions(now);
  const actions = useActions();
  const openQuestEditor = useUi((state) => state.openQuestEditor);

  const [view, setView] = useState<View>('list');
  const [scope, setScope] = useState<Scope>('active');
  const [type, setType] = useState<QuestType | ''>('');
  const [difficulty, setDifficulty] = useState<Difficulty | ''>('');
  const [search, setSearch] = useState('');
  const [pendingDelete, setPendingDelete] = useState<Quest | null>(null);
  const templates = useQuestTemplates();
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [dropTarget, setDropTarget] = useState<QuestStatus | null>(null);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const doneIds = new Set(completions.keys());
    return quests
      .filter((quest) =>
        view === 'board' ? !['draft', 'archived'].includes(quest.status) : inScope(quest, scope),
      )
      .filter((quest) => !type || quest.type === type)
      .filter((quest) => !difficulty || quest.difficulty === difficulty)
      .filter(
        (quest) =>
          !needle ||
          [quest.title, quest.description, quest.category, ...quest.tags]
            .join(' ')
            .toLowerCase()
            .includes(needle),
      )
      .sort(compareQuests(doneIds));
  }, [quests, completions, view, scope, type, difficulty, search]);

  const hasFilters =
    Boolean(type || difficulty || search.trim()) || (view === 'list' && scope !== 'active');

  const onDrop = (status: QuestStatus) => (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDropTarget(null);
    const quest = quests.find((item) => item.id === event.dataTransfer.getData('text/quest-id'));
    if (!quest || quest.status === status) return;
    if (status === 'completed') {
      if (quest.recurrence === 'none') void actions.completeQuest(quest);
      return;
    }
    const completion = completions.get(quest.id);
    if (quest.status === 'completed' && completion) {
      void actions
        .undoCompletion(completion.id)
        .then(() => actions.setQuestStatus(quest.id, status as EditableStatus));
      return;
    }
    void actions.setQuestStatus(quest.id, status as EditableStatus);
  };

  return (
    <>
      <PageHeader
        title={t('nav.quests')}
        lead={t('quests.lead')}
        actions={
          <>
            {templates.length > 0 && (
              <Button onClick={() => setTemplatesOpen(true)}>
                <LayoutTemplate className="h-4 w-4" aria-hidden="true" />
                {t('templates.open')}
              </Button>
            )}
            <Button variant="primary" onClick={() => openQuestEditor()}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t('quests.new')}
            </Button>
          </>
        }
      />

      <Dialog
        open={templatesOpen}
        onOpenChange={setTemplatesOpen}
        title={t('templates.title')}
        description={t('templates.body')}
        size="sm"
      >
        <ul className="flex flex-col divide-y divide-line/60" data-testid="template-list">
          {templates.map((template) => (
            <li key={template.id} className="flex items-center gap-2 py-2">
              <span className="min-w-0 flex-1 break-words">{template.name}</span>
              <Button
                size="sm"
                variant="primary"
                aria-label={t('templates.use', { name: template.name })}
                onClick={() => {
                  setTemplatesOpen(false);
                  openQuestEditor(undefined, { template: template.quest });
                }}
              >
                {t('templates.useShort')}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="!h-9 !w-9"
                aria-label={t('templates.delete', { name: template.name })}
                onClick={() => void actions.deleteQuestTemplate(template.id)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      </Dialog>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-[minmax(0,1fr)_11rem_11rem_13.5rem_auto]">
        <div className="relative col-span-2 sm:col-span-4 xl:col-span-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <Input
            type="search"
            className="pl-9"
            placeholder={t('quests.searchPlaceholder')}
            aria-label={t('quests.searchPlaceholder')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Select
          aria-label={t('quests.filter.scope')}
          value={scope}
          disabled={view === 'board'}
          onChange={(event) => setScope(event.target.value as Scope)}
        >
          {(['active', 'completed', 'draft', 'archived', 'all'] as const).map((item) => (
            <option key={item} value={item}>
              {t(`quests.scope.${item}`)}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t('quests.form.type')}
          value={type}
          onChange={(event) => setType(event.target.value as QuestType | '')}
        >
          <option value="">{t('quests.filter.anyType')}</option>
          {QUEST_TYPES.map((item) => (
            <option key={item} value={item}>
              {t(`quest.type.${item}`)}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t('quests.form.difficulty')}
          value={difficulty}
          onChange={(event) => setDifficulty(event.target.value as Difficulty | '')}
        >
          <option value="">{t('quests.filter.anyDifficulty')}</option>
          {DIFFICULTIES.map((item) => (
            <option key={item} value={item}>
              {t(`quest.difficulty.${item}`)}
            </option>
          ))}
        </Select>
        <div
          className="flex rounded-[calc(var(--sys-radius)*0.7)] border border-line p-0.5"
          role="group"
          aria-label={t('quests.view.label')}
        >
          {(
            [
              ['list', List],
              ['board', Columns3],
            ] as const
          ).map(([id, Icon]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              title={t(`quests.view.${id}`)}
              className={cn(
                'inline-flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[calc(var(--sys-radius)*0.5)] px-2 text-sm sm:px-3',
                view === id ? 'bg-primary/15 text-primary' : 'text-muted hover:text-fg',
              )}
              onClick={() => setView(id)}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="max-xl:sr-only">{t(`quests.view.${id}`)}</span>
            </button>
          ))}
        </div>
      </div>

      {quests.length === 0 ? (
        <EmptyState
          title={t('quests.empty.title')}
          hint={t('quests.empty.hint')}
          action={
            <Button variant="primary" onClick={() => openQuestEditor()}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t('quests.empty.action')}
            </Button>
          }
        />
      ) : view === 'list' ? (
        filtered.length === 0 ? (
          <EmptyState
            title={t(hasFilters ? 'quests.noMatches.title' : 'quests.allDone.title')}
            hint={t(hasFilters ? 'quests.noMatches.hint' : 'quests.allDone.hint')}
          />
        ) : (
          <ul className="flex flex-col gap-2" data-testid="quest-list">
            {filtered.map((quest) => (
              <li key={quest.id}>
                <QuestCard
                  quest={quest}
                  completion={completions.get(quest.id)}
                  now={now}
                  onRequestDelete={setPendingDelete}
                />
              </li>
            ))}
          </ul>
        )
      ) : (
        <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
          <div className="grid min-w-[1100px] grid-cols-5 gap-3">
            {BOARD_COLUMNS.map((status) => {
              const items = filtered.filter((quest) => quest.status === status);
              return (
                <section
                  key={status}
                  aria-label={t(`quest.status.${status}`)}
                  className={cn(
                    'flex min-h-48 flex-col gap-2 rounded-[var(--sys-radius)] border border-dashed border-line/70 p-2 transition-colors',
                    dropTarget === status && 'border-primary bg-primary/5',
                  )}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDropTarget(status);
                  }}
                  onDragLeave={() =>
                    setDropTarget((current) => (current === status ? null : current))
                  }
                  onDrop={onDrop(status)}
                >
                  <h2 className="flex items-center justify-between px-1 font-sans text-sm font-medium text-muted">
                    {t(`quest.status.${status}`)}
                    <span className="tabular-nums">{items.length}</span>
                  </h2>
                  {items.map((quest) => (
                    <div key={quest.id} className="flex flex-col gap-1">
                      <QuestCard
                        quest={quest}
                        completion={completions.get(quest.id)}
                        now={now}
                        compact
                        stacked
                        draggable
                        onRequestDelete={setPendingDelete}
                      />
                      {quest.status !== 'completed' && (
                        <Select
                          className="h-9 text-sm"
                          aria-label={t('quests.moveTo', { title: quest.title })}
                          value={quest.status}
                          onChange={(event) =>
                            void actions.setQuestStatus(
                              quest.id,
                              event.target.value as EditableStatus,
                            )
                          }
                        >
                          {BOARD_COLUMNS.filter((item) => item !== 'completed').map((item) => (
                            <option key={item} value={item}>
                              {t(`quest.status.${item}`)}
                            </option>
                          ))}
                        </Select>
                      )}
                    </div>
                  ))}
                </section>
              );
            })}
          </div>
        </div>
      )}

      <Dialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title={t('quests.deleteConfirm.title')}
        description={t('quests.deleteConfirm.body')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingDelete(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (pendingDelete) void actions.deleteQuest(pendingDelete);
                setPendingDelete(null);
              }}
            >
              {t('common.delete')}
            </Button>
          </>
        }
      >
        <p className="break-words font-medium">{pendingDelete?.title}</p>
      </Dialog>
    </>
  );
}
