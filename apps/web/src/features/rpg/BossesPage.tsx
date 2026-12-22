import {
  BOSS_SIGILS,
  buildBossViews,
  dayKey,
  type Boss,
  type BossView,
  type Language,
} from '@system/core';
import { Pencil, Plus, Swords, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { formatDay } from '@/data/format';
import { useBosses, useQuests, useSettings } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { useNow } from '@/data/use-now';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Chip, Field, Input, Select, Textarea } from '@/ui/Field';
import { EmptyState, PageHeader } from '@/ui/Panel';

const SIGIL_PATHS: Record<string, string> = {
  gate: 'M10 44V18l14-12 14 12v26M18 44V28h12v16M6 18h36',
  tower: 'M16 44V16l-4-4V6h6v4h4V6h4v4h4V6h6v6l-4 4v28ZM21 44V32h6v12M21 22h6',
  storm: 'M14 22a10 10 0 0 1 19-4 8 8 0 0 1 1 16H16a7 7 0 0 1-2-12ZM25 26l-6 9h7l-4 9',
  maze: 'M6 6h36v36H6ZM14 14h20v20H14ZM22 22h4v4h-4ZM24 6v8M6 24h8M24 34v8M34 24h8',
  summit: 'M4 42 18 16l7 10 5-8 14 24ZM18 16l-3 8 4-2 3 4M30 18l-2 6 4-1',
};

/** A boss emblem drawn from simple shapes; it dims as the boss loses health. */
function BossSigil({
  sigil,
  fraction,
  defeated,
}: {
  sigil: string;
  fraction: number;
  defeated: boolean;
}) {
  return (
    <svg viewBox="0 0 48 48" className="h-20 w-20 shrink-0" fill="none" aria-hidden="true">
      <circle cx="24" cy="24" r="23" stroke="var(--sys-line)" strokeWidth="1" />
      <circle
        cx="24"
        cy="24"
        r="23"
        stroke={defeated ? 'var(--sys-success)' : 'var(--sys-danger)'}
        strokeWidth="2"
        strokeDasharray={`${(defeated ? 1 : fraction) * 144.5} 144.5`}
        transform="rotate(-90 24 24)"
        strokeLinecap="round"
      />
      <path
        d={SIGIL_PATHS[sigil] ?? SIGIL_PATHS.gate}
        stroke={defeated ? 'var(--sys-success)' : 'var(--sys-danger)'}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        transform="translate(7.2 7.2) scale(0.7)"
        opacity={defeated ? 0.9 : 0.45 + fraction * 0.55}
      />
    </svg>
  );
}

function BossDialog({ boss, onClose }: { boss: Boss | null; onClose: () => void }) {
  const { t } = useTranslation();
  const actions = useActions();
  const [name, setName] = useState(boss?.name ?? '');
  const [description, setDescription] = useState(boss?.description ?? '');
  const [maxHp, setMaxHp] = useState(String(boss?.maxHp ?? 1000));
  const [deadline, setDeadline] = useState(boss?.deadline ?? '');
  const [sigil, setSigil] = useState(boss?.sigil ?? 'gate');
  const [error, setError] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const hp = Number.parseInt(maxHp, 10);
    if (!name.trim() || !(hp >= 50 && hp <= 50_000)) return setError(true);
    const input = { name, description, maxHp: hp, deadline: deadline || null, sigil };
    const saved = boss ? await actions.updateBoss(boss.id, input) : await actions.createBoss(input);
    if (saved) onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(boss ? 'bosses.editTitle' : 'bosses.new')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="boss-form">
            {t(boss ? 'common.save' : 'bosses.create')}
          </Button>
        </>
      }
    >
      <form
        id="boss-form"
        onSubmit={(event) => void submit(event)}
        noValidate
        className="grid gap-4"
      >
        <Field
          label={t('bosses.form.name')}
          htmlFor="boss-name"
          error={error ? t('bosses.form.invalid') : undefined}
        >
          <Input
            id="boss-name"
            autoFocus
            maxLength={80}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError(false);
            }}
          />
        </Field>
        <Field label={t('projects.form.description')} htmlFor="boss-description">
          <Textarea
            id="boss-description"
            rows={2}
            maxLength={1000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t('bosses.form.hp')} htmlFor="boss-hp">
            <Input
              id="boss-hp"
              type="number"
              inputMode="numeric"
              min={50}
              max={50000}
              value={maxHp}
              onChange={(event) => setMaxHp(event.target.value)}
            />
          </Field>
          <Field label={t('bosses.form.deadline')} htmlFor="boss-deadline">
            <Input
              id="boss-deadline"
              type="date"
              value={deadline}
              onChange={(event) => setDeadline(event.target.value)}
            />
          </Field>
          <Field label={t('bosses.form.sigil')} htmlFor="boss-sigil">
            <Select
              id="boss-sigil"
              value={sigil}
              onChange={(event) => setSigil(event.target.value)}
            >
              {BOSS_SIGILS.map((id) => (
                <option key={id} value={id}>
                  {t(`bosses.sigil.${id}`)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <p className="text-sm text-muted">{t('bosses.form.hint')}</p>
      </form>
    </Dialog>
  );
}

function Card({ view, onEdit }: { view: BossView; onEdit: () => void }) {
  const { t, i18n } = useTranslation();
  const actions = useActions();
  const openQuestEditor = useUi((state) => state.openQuestEditor);
  const { boss } = view;
  const icon =
    'inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-fg/5 hover:text-fg';
  return (
    <article
      className="sys-window flex h-full flex-col gap-3 p-4"
      data-testid="boss"
      data-state={view.state}
    >
      <div className="flex items-start gap-3">
        <BossSigil
          sigil={boss.sigil}
          fraction={view.fraction}
          defeated={view.state === 'defeated'}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-1">
            <h2 className="min-w-0 flex-1 break-words text-lg">{boss.name}</h2>
            <button
              type="button"
              className={icon}
              aria-label={t('bosses.edit', { name: boss.name })}
              onClick={onEdit}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={cn(icon, 'hover:bg-danger/10 hover:text-danger')}
              aria-label={t('bosses.delete', { name: boss.name })}
              onClick={() => void actions.deleteBoss(boss.id)}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Chip
              tone={
                view.state === 'defeated'
                  ? 'success'
                  : view.state === 'ready'
                    ? 'warn'
                    : view.state === 'left'
                      ? 'neutral'
                      : 'danger'
              }
            >
              {t(`bosses.state.${view.state}`)}
            </Chip>
            <Chip tone="primary" className="font-display font-semibold tabular-nums">
              +{view.xpReward} XP
            </Chip>
            {boss.deadline && (
              <span className="text-sm text-muted">
                {formatDay(`${boss.deadline}T12:00:00Z`, i18n.language as Language, 'UTC')}
              </span>
            )}
          </div>
        </div>
      </div>
      {boss.description && <p className="break-words text-sm text-muted">{boss.description}</p>}
      <div>
        <div
          className="h-3 overflow-hidden rounded-full bg-line/60"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={boss.maxHp}
          aria-valuenow={view.hp}
          aria-label={t('bosses.hpLabel', { name: boss.name })}
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-danger to-warn transition-[width] duration-700"
            style={{ width: `${view.fraction * 100}%` }}
          />
        </div>
        <p className="mt-1 text-sm tabular-nums text-muted" data-testid="boss-hp">
          {t('bosses.hp', { hp: view.hp, max: boss.maxHp })} ·{' '}
          {t('bosses.quests', { count: view.quests.length })}
        </p>
      </div>
      <div className="mt-auto flex flex-wrap gap-2">
        {view.state === 'ready' && (
          <Button size="sm" variant="primary" onClick={() => void actions.defeatBoss(boss)}>
            <Swords className="h-4 w-4" aria-hidden="true" />
            {t('bosses.finish')}
          </Button>
        )}
        {view.state !== 'defeated' && (
          <Button size="sm" onClick={() => openQuestEditor(undefined, { bossId: boss.id })}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('bosses.questFor')}
          </Button>
        )}
      </div>
      {view.state === 'left' && <p className="text-sm text-muted">{t('bosses.leftHint')}</p>}
    </article>
  );
}

export function BossesPage() {
  const { t } = useTranslation();
  const settings = useSettings();
  const views = buildBossViews(useBosses(), useQuests(), dayKey(useNow(), settings.timeZone));
  const [dialog, setDialog] = useState<{ boss: Boss | null } | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('nav.bosses')}
        lead={t('bosses.lead')}
        actions={
          <Button variant="primary" onClick={() => setDialog({ boss: null })}>
            <Plus className="h-5 w-5" aria-hidden="true" />
            {t('bosses.new')}
          </Button>
        }
      />
      {views.length === 0 ? (
        <EmptyState title={t('bosses.empty.title')} hint={t('bosses.empty.hint')} />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2" data-testid="boss-list">
          {views.map((view) => (
            <li key={view.boss.id}>
              <Card view={view} onEdit={() => setDialog({ boss: view.boss })} />
            </li>
          ))}
        </ul>
      )}
      {dialog && (
        <BossDialog
          key={dialog.boss?.id ?? 'new'}
          boss={dialog.boss}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
