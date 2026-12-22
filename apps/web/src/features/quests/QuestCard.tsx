import { subtaskProgress, type Language, type Quest, type QuestCompletion } from '@system/core';
import { Check, Clock, Pencil, Repeat, Trash2 } from 'lucide-react';
import type { DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { formatDateTime } from '@/data/format';
import { useSettings, useSkills } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { cn } from '@/ui/cn';
import { Chip } from '@/ui/Field';
import { DIFFICULTY_TONES, isOverdue } from './quest-view';

interface QuestCardProps {
  quest: Quest;
  /** The completion that currently marks this quest as done, if any. */
  completion: QuestCompletion | undefined;
  now: Date;
  /** Hides description, subtask list and secondary chips (dashboard, board). */
  compact?: boolean;
  /** Narrow column layout: title on top, controls in a row below (board). */
  stacked?: boolean;
  draggable?: boolean;
  onRequestDelete?: (quest: Quest) => void;
}

export function QuestCard({
  quest,
  completion,
  now,
  compact,
  stacked,
  draggable,
  onRequestDelete,
}: QuestCardProps) {
  const { t, i18n } = useTranslation();
  const actions = useActions();
  const settings = useSettings();
  const skills = useSkills();
  const linkedSkills = (quest.skillIds ?? []).flatMap(
    (id) => skills.find((skill) => skill.id === id) ?? [],
  );
  const openQuestEditor = useUi((state) => state.openQuestEditor);
  const done = completion !== undefined;
  const progress = subtaskProgress(quest);
  const overdue = !done && isOverdue(quest, now);

  const toggle = () =>
    done ? void actions.undoCompletion(completion.id) : void actions.completeQuest(quest);

  const onDragStart = (event: DragEvent<HTMLElement>) => {
    event.dataTransfer.setData('text/quest-id', quest.id);
    event.dataTransfer.effectAllowed = 'move';
  };

  const completeButton = (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={done}
      aria-label={t(done ? 'quests.undoCompletion' : 'quests.complete', { title: quest.title })}
      title={t(done ? 'quests.undoCompletionShort' : 'quests.completeShort')}
      className={cn(
        'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 transition-colors',
        !stacked && 'mt-0.5',
        done
          ? 'border-success bg-success/15 text-success'
          : 'border-line text-line hover:border-primary hover:text-primary',
      )}
    >
      <Check className="h-5 w-5" aria-hidden="true" />
    </button>
  );

  const actionButtons = (
    <div
      className={cn(
        'flex shrink-0 gap-0.5',
        !stacked && 'flex-col sm:flex-row',
        stacked && 'ml-auto',
      )}
    >
      <button
        type="button"
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-fg/5 hover:text-fg"
        aria-label={t('quests.edit', { title: quest.title })}
        onClick={() => openQuestEditor(quest.id)}
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
      </button>
      {onRequestDelete && (
        <button
          type="button"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
          aria-label={t('quests.delete', { title: quest.title })}
          onClick={() => onRequestDelete(quest)}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );

  return (
    <article
      className={cn(
        'sys-window flex gap-3 p-3 transition-colors hover:border-muted',
        stacked && 'flex-col',
        done && 'opacity-70',
        draggable && 'cursor-grab active:cursor-grabbing',
      )}
      draggable={draggable}
      onDragStart={draggable ? onDragStart : undefined}
      data-testid="quest-card"
      data-done={done}
    >
      {!stacked && completeButton}

      <div className="min-w-0 flex-1">
        <h3
          className={cn(
            'break-words font-sans text-[15px] font-medium leading-snug',
            done && 'line-through decoration-muted',
          )}
        >
          {quest.title}
        </h3>

        {!compact && quest.description && (
          <p className="mt-1 line-clamp-2 break-words text-sm text-muted">{quest.description}</p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <Chip tone="primary" className="font-display font-semibold tabular-nums">
            +{quest.xpReward} XP
          </Chip>
          <Chip>{t(`quest.type.${quest.type}`)}</Chip>
          <Chip tone={DIFFICULTY_TONES[quest.difficulty]}>
            {t(`quest.difficulty.${quest.difficulty}`)}
          </Chip>
          {quest.recurrence !== 'none' && (
            <Chip>
              <Repeat className="h-3 w-3" aria-hidden="true" />
              {t(`quest.recurrence.${quest.recurrence}`)}
            </Chip>
          )}
          {quest.deadline && (
            <Chip tone={overdue ? 'warn' : 'neutral'}>
              <Clock className="h-3 w-3" aria-hidden="true" />
              {overdue && `${t('quests.deadlinePassed')} · `}
              {formatDateTime(quest.deadline, i18n.language as Language, settings.timeZone)}
            </Chip>
          )}
          {!compact &&
            linkedSkills.map((skill) => (
              <Chip key={skill.id} tone="accent">
                {skill.name}
              </Chip>
            ))}
          {!compact && quest.category && <Chip>{quest.category}</Chip>}
          {!compact && quest.creditReward > 0 && <Chip>+{quest.creditReward} SC</Chip>}
          {!compact && quest.tags.map((tag) => <Chip key={tag}>#{tag}</Chip>)}
        </div>

        {progress !== null && (
          <div className="mt-3">
            {!compact && (
              <ul className="mb-2 flex flex-col gap-1">
                {quest.subtasks.map((subtask) => (
                  <li key={subtask.id}>
                    <label className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0 accent-[var(--sys-primary)]"
                        checked={subtask.done}
                        onChange={() => void actions.toggleSubtask(quest.id, subtask.id)}
                      />
                      <span
                        className={cn('break-words', subtask.done && 'text-muted line-through')}
                      >
                        {subtask.title}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <div
              className="h-1.5 overflow-hidden rounded-full bg-line/60"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={quest.subtasks.length}
              aria-valuenow={quest.subtasks.filter((item) => item.done).length}
              aria-label={t('quests.subtaskProgress')}
            >
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-300"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {stacked ? (
        <div className="flex items-center gap-2">
          {completeButton}
          {actionButtons}
        </div>
      ) : (
        actionButtons
      )}
    </article>
  );
}
