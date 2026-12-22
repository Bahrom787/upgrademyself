import { skillHistory, type Language } from '@system/core';
import { Check, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useActions } from '@/data/actions';
import { formatDateTime, formatNumber } from '@/data/format';
import {
  useBooks,
  useClasses,
  useNotes,
  useQuests,
  useSettings,
  useSkillViews,
  useXpLedger,
} from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Chip } from '@/ui/Field';
import { SkillRing } from './SkillRing';
import { categoryLabel, STATE_TONES } from './skill-view';

const HISTORY_LIMIT = 12;

/** Skill window: progress, requirements, linked quests and the history of its growth. */
export function SkillDetail() {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const skillId = useUi((state) => state.skillDetailId);
  const close = useUi((state) => state.closeSkillDetail);
  const openSkillDetail = useUi((state) => state.openSkillDetail);
  const openSkillEditor = useUi((state) => state.openSkillEditor);
  const openQuestEditor = useUi((state) => state.openQuestEditor);
  const views = useSkillViews();
  const quests = useQuests();
  const classes = useClasses();
  const ledger = useXpLedger();
  const settings = useSettings();
  const actions = useActions();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const view = views.find((item) => item.skill.id === skillId);
  const history = useMemo(() => (skillId ? skillHistory(skillId, ledger) : []), [skillId, ledger]);
  const books = useBooks();
  const notes = useNotes();
  const materials = {
    books: books.filter((book) => skillId !== null && book.skillIds.includes(skillId)),
    notes: notes.filter((note) => skillId !== null && note.skillIds.includes(skillId)),
  };

  if (!view) return null;

  const { skill, progress, state } = view;
  const byId = new Map(views.map((item) => [item.skill.id, item]));
  const prerequisites = skill.prerequisiteIds.flatMap((id) => byId.get(id) ?? []);
  const children = views.filter((item) => item.skill.parentId === skill.id);
  const parent = skill.parentId ? byId.get(skill.parentId) : undefined;
  const linkedQuests = quests.filter((quest) => (quest.skillIds ?? []).includes(skill.id));
  const skillClass = classes.find((item) => item.id === skill.classId);

  const onOpenChange = (open: boolean): void => {
    if (!open) {
      setConfirmDelete(false);
      close();
    }
  };

  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={skill.name}
      footer={
        confirmDelete ? (
          <>
            <p className="mr-auto self-center text-sm text-muted">{t('skills.deleteConfirm')}</p>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmDelete(false);
                close();
                void actions.deleteSkill(skill);
              }}
            >
              {t('common.delete')}
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" className="mr-auto" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t('common.delete')}
            </Button>
            <Button onClick={() => openSkillEditor(skill.id)}>
              <Pencil className="h-4 w-4" aria-hidden="true" />
              {t('skills.edit')}
            </Button>
          </>
        )
      }
    >
      <div className="grid gap-5" data-testid="skill-detail">
        <div className="flex items-center gap-4">
          <SkillRing view={view} size={64} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Chip tone={STATE_TONES[state]}>{t(`skills.state.${state}`)}</Chip>
              <Chip>{categoryLabel(skill.category, t)}</Chip>
              {skillClass && <Chip tone="accent">{skillClass.name}</Chip>}
            </div>
            <p className="mt-2 text-sm tabular-nums text-muted">
              <span className="font-display text-base font-semibold text-fg">
                {t('player.levelFull', { level: progress.level })}
              </span>{' '}
              · {formatNumber(progress.xpIntoLevel, language)} /{' '}
              {formatNumber(progress.xpForNextLevel, language)} XP
            </p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line/60">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-500"
                style={{ width: `${progress.fraction * 100}%` }}
              />
            </div>
          </div>
        </div>

        {skill.description && <p className="break-words">{skill.description}</p>}

        {state === 'locked' && (
          <p className="rounded-lg border border-line px-3 py-2 text-sm text-muted">
            {t('skills.lockedNote')}
          </p>
        )}

        {(prerequisites.length > 0 || parent || children.length > 0) && (
          <section>
            <h3 className="mb-2 font-sans text-sm font-medium text-muted">{t('skills.links')}</h3>
            <ul className="flex flex-col gap-1.5 text-sm">
              {prerequisites.map((item) => {
                const met = item.progress.level >= 1;
                return (
                  <li key={item.skill.id} className="flex items-center gap-2">
                    {met ? (
                      <Check className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                    ) : (
                      <Lock className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                    )}
                    <span className="text-muted">{t('skills.requires')}</span>
                    <button
                      type="button"
                      className="truncate text-primary underline-offset-4 hover:underline"
                      onClick={() => openSkillDetail(item.skill.id)}
                    >
                      {item.skill.name}
                    </button>
                    <span className="ml-auto shrink-0 text-muted">
                      {t(met ? 'skills.requirementMet' : 'skills.requirementUnmet')}
                    </span>
                  </li>
                );
              })}
              {parent && (
                <li className="flex items-center gap-2">
                  <span className="text-muted">{t('skills.partOf')}</span>
                  <button
                    type="button"
                    className="truncate text-primary underline-offset-4 hover:underline"
                    onClick={() => openSkillDetail(parent.skill.id)}
                  >
                    {parent.skill.name}
                  </button>
                </li>
              )}
              {children.length > 0 && (
                <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-muted">{t('skills.includes')}</span>
                  {children.map((item) => (
                    <button
                      key={item.skill.id}
                      type="button"
                      className="text-primary underline-offset-4 hover:underline"
                      onClick={() => openSkillDetail(item.skill.id)}
                    >
                      {item.skill.name}
                    </button>
                  ))}
                </li>
              )}
            </ul>
          </section>
        )}

        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="font-sans text-sm font-medium text-muted">{t('skills.quests')}</h3>
            <Button
              size="sm"
              onClick={() => {
                close();
                openQuestEditor(undefined, { skillIds: [skill.id] });
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('skills.newQuest')}
            </Button>
          </div>
          {linkedQuests.length === 0 ? (
            <p className="text-sm text-muted">{t('skills.noQuests')}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line/60 text-sm">
              {linkedQuests.map((quest) => (
                <li key={quest.id} className="flex items-baseline gap-3 py-1.5">
                  <span
                    className={cn(
                      'min-w-0 flex-1 break-words',
                      quest.status === 'completed' && 'text-muted line-through',
                    )}
                  >
                    {quest.title}
                  </span>
                  <span className="shrink-0 text-xs text-muted">
                    {t(`quest.status.${quest.status}`)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {(materials.books.length > 0 || materials.notes.length > 0) && (
          <section data-testid="skill-materials">
            <h3 className="mb-2 font-sans text-sm font-medium text-muted">
              {t('skills.materials')}
            </h3>
            <ul className="flex flex-col divide-y divide-line/60 text-sm">
              {materials.books.map((book) => (
                <li key={book.id} className="flex items-baseline gap-3 py-1.5">
                  <Link
                    to="/library"
                    className="min-w-0 flex-1 break-words hover:text-primary"
                    onClick={close}
                  >
                    {book.title}
                  </Link>
                  <span className="shrink-0 text-xs text-muted">
                    {t(`library.kind.${book.kind}`)}
                  </span>
                </li>
              ))}
              {materials.notes.map((note) => (
                <li key={note.id} className="flex items-baseline gap-3 py-1.5">
                  <Link
                    to="/knowledge"
                    className="min-w-0 flex-1 break-words hover:text-primary"
                    onClick={close}
                  >
                    {note.title}
                  </Link>
                  <span className="shrink-0 text-xs text-muted">{t('skills.materialNote')}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <h3 className="mb-2 font-sans text-sm font-medium text-muted">{t('skills.history')}</h3>
          {history.length === 0 ? (
            <p className="text-sm text-muted">{t('skills.noHistory')}</p>
          ) : (
            <ul
              className="flex flex-col divide-y divide-line/60 text-sm"
              data-testid="skill-history"
            >
              {history.slice(0, HISTORY_LIMIT).map(({ entry, share }) => (
                <li key={entry.id} className="flex items-baseline gap-3 py-1.5">
                  <span className="min-w-0 flex-1 truncate">
                    {entry.note || t(`ledger.source.${entry.sourceKind}`)}
                    {entry.sourceKind === 'reversal' && (
                      <span className="text-muted"> — {t('ledger.reversed')}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-xs text-muted">
                    {formatDateTime(entry.createdAt, language, settings.timeZone)}
                  </span>
                  <span
                    className={cn(
                      'w-14 shrink-0 text-right font-display font-semibold tabular-nums',
                      share >= 0 ? 'text-primary' : 'text-muted',
                    )}
                  >
                    {share >= 0 ? '+' : '−'}
                    {Math.round(Math.abs(share))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Dialog>
  );
}
