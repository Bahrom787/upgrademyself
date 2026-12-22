import { ATTRIBUTES, attributePoints, type Language } from '@system/core';
import { Undo2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useActions } from '@/data/actions';
import { formatDateTime, formatNumber } from '@/data/format';
import {
  useCompletions,
  useCosmetics,
  useLedgerStats,
  usePlayer,
  useSettings,
  useUpgradeCatalog,
  useXpLedger,
} from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Chip } from '@/ui/Field';
import { Field, Input } from '@/ui/Field';
import { PageHeader, Panel, PanelTitle } from '@/ui/Panel';
import { Avatar, LevelSigil, RankBadge } from '@/ui/Sigils';
import { Emblem, SigilFrame } from '@/ui/Cosmetics';
import { XpBar } from '@/ui/XpBar';
import { ClassProgress } from './ClassProgress';
import { AvatarPicker, ClassPicker } from './pickers';
import { Radar } from './Radar';

const HISTORY_PAGE = 20;

function IdentityForm() {
  const { t } = useTranslation();
  const { character } = usePlayer();
  const actions = useActions();
  const pushToast = useUi((state) => state.pushToast);
  const [name, setName] = useState(character.name);
  const [nickname, setNickname] = useState(character.nickname);
  const [title, setTitle] = useState(character.title);
  const [avatarId, setAvatarId] = useState(character.avatarId);

  const dirty =
    name !== character.name ||
    nickname !== character.nickname ||
    title !== character.title ||
    avatarId !== character.avatarId;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const saved = await actions.updateCharacter({ name, nickname, title, avatarId });
    if (saved) pushToast({ kind: 'success', title: t('profile.saved'), durationMs: 3000 });
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('profile.name')} htmlFor="profile-name">
          <Input
            id="profile-name"
            value={name}
            maxLength={60}
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label={t('profile.nickname')} htmlFor="profile-nickname">
          <Input
            id="profile-nickname"
            value={nickname}
            maxLength={40}
            autoComplete="off"
            onChange={(event) => setNickname(event.target.value)}
          />
        </Field>
        <Field
          label={t('profile.title')}
          htmlFor="profile-title"
          hint={t('profile.titleHint')}
          className="sm:col-span-2"
        >
          <Input
            id="profile-title"
            value={title}
            maxLength={60}
            autoComplete="off"
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>
      </div>
      <AvatarPicker value={avatarId} onChange={setAvatarId} />
      <div>
        <Button variant="primary" type="submit" disabled={!dirty}>
          {t('profile.save')}
        </Button>
      </div>
    </form>
  );
}

export function ProfilePage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const player = usePlayer();
  const settings = useSettings();
  const stats = useLedgerStats();
  const ledger = useXpLedger();
  const completions = useCompletions();
  const actions = useActions();
  const [historyLimit, setHistoryLimit] = useState(HISTORY_PAGE);

  const { character, progress, rank } = player;
  const cosmetics = useCosmetics();
  const catalog = useUpgradeCatalog();
  const completedCount = completions.filter((item) => item.undoneAt === null).length;
  const attributes = ATTRIBUTES.map((id) => ({
    id,
    label: t(`attribute.${id}`),
    value: attributePoints(stats.byAttribute[id] ?? 0),
  }));
  const completionByXp = new Map(
    completions
      .filter((item) => item.undoneAt === null)
      .map((item) => [item.xpTransactionId, item]),
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('nav.profile')} lead={t('profile.lead')} />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Panel marked className="p-5">
          <div className="flex flex-col items-center gap-3 text-center">
            <SigilFrame frame={cosmetics.frame}>
              <LevelSigil
                level={progress.level}
                fraction={progress.fraction}
                rankId={rank.id}
                size={148}
                label={t('player.levelFull', { level: progress.level })}
              />
            </SigilFrame>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Avatar avatarId={character.avatarId} size={36} />
              <p className="break-words font-display text-xl font-semibold">
                {character.name || t('player.unnamed')}
              </p>
              <RankBadge rankId={rank.id} />
            </div>
            {(character.nickname || character.title) && (
              <p className="text-muted">
                {[character.nickname && `@${character.nickname}`, character.title]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            {(cosmetics.title || cosmetics.specialization) && (
              <p className="flex flex-wrap justify-center gap-1.5" data-testid="worn-cosmetics">
                {cosmetics.title && <Chip tone="accent">{cosmetics.title.name}</Chip>}
                {cosmetics.specialization && (
                  <Chip tone="primary">
                    {t('upgrades.specialization', { name: cosmetics.specialization.name })}
                  </Chip>
                )}
              </p>
            )}
            <p className="text-sm text-muted">{t(`rank.description.${rank.id}`)}</p>
          </div>
          <div className="mt-4">
            <XpBar progress={progress} />
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            {(
              [
                ['profile.stat.quests', completedCount],
                ['profile.stat.totalXp', progress.totalXp],
                ['profile.stat.credits', character.credits],
                ['profile.stat.skillPoints', player.skillPoints.available],
              ] as const
            ).map(([key, value]) => (
              <div key={key} className="rounded-xl border border-line/70 p-3">
                <dd className="font-display text-xl font-semibold tabular-nums">
                  {formatNumber(value, language)}
                </dd>
                <dt className="mt-0.5 text-sm text-muted">{t(key)}</dt>
              </div>
            ))}
          </dl>
        </Panel>

        <div className="flex flex-col gap-4">
          <Panel className="p-5">
            <PanelTitle>{t('profile.identity')}</PanelTitle>
            <IdentityForm
              key={[character.name, character.nickname, character.title, character.avatarId].join(
                '\u0000',
              )}
            />
          </Panel>

          <Panel className="p-5">
            <PanelTitle>{t('profile.classes')}</PanelTitle>
            <p className="mb-3 text-sm text-muted">{t('profile.classesHint')}</p>
            <ClassPicker showLevels />
          </Panel>
        </div>
      </div>

      <Panel className="p-5">
        <PanelTitle>{t('profile.classProgress.title')}</PanelTitle>
        <ClassProgress />
      </Panel>

      <Panel className="p-5" data-testid="collection">
        <PanelTitle
          aside={
            <Link
              to="/upgrades"
              className="text-sm text-primary underline-offset-4 hover:underline"
            >
              {t('upgrades.open')}
            </Link>
          }
        >
          {t('upgrades.collection')}
        </PanelTitle>
        <ul className="flex flex-wrap gap-4">
          {catalog
            .filter((upgrade) => upgrade.kind === 'collectible')
            .map((upgrade) => {
              const owned = cosmetics.owned.has(upgrade.id);
              return (
                <li key={upgrade.id} className="flex w-20 flex-col items-center gap-1 text-center">
                  <Emblem id={upgrade.value} locked={!owned} />
                  <span className={cn('break-words text-xs', !owned && 'text-muted')}>
                    {upgrade.name}
                  </span>
                </li>
              );
            })}
        </ul>
      </Panel>

      <Panel className="p-5">
        <PanelTitle>{t('profile.attributes')}</PanelTitle>
        <p className="mb-3 max-w-[70ch] text-sm text-muted">{t('profile.attributesHint')}</p>
        <div className="grid items-center gap-4 md:grid-cols-[340px_minmax(0,1fr)]">
          <Radar
            values={attributes}
            highlight={
              attributes.find((item) => item.id === cosmetics.specialization?.value)?.label
            }
          />
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {attributes.map((attribute) => (
              <li
                key={attribute.id}
                className="flex items-baseline justify-between gap-3 border-b border-line/50 py-1.5"
              >
                <span>{attribute.label}</span>
                <span className="font-display font-semibold tabular-nums text-primary">
                  {attribute.value}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Panel>

      <Panel className="p-5">
        <PanelTitle>{t('profile.history')}</PanelTitle>
        {ledger.length === 0 ? (
          <p className="text-sm text-muted">{t('dashboard.recentXpEmpty')}</p>
        ) : (
          <>
            <ul className="flex flex-col divide-y divide-line/60" data-testid="xp-history">
              {ledger.slice(0, historyLimit).map((entry) => {
                const completion = completionByXp.get(entry.id);
                return (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm"
                  >
                    <span className="min-w-0 flex-1 basis-40 break-words">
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
                        'w-16 shrink-0 text-right font-display font-semibold tabular-nums',
                        entry.amount >= 0 && !entry.reversedById ? 'text-primary' : 'text-muted',
                        entry.reversedById && 'line-through',
                      )}
                    >
                      {entry.amount >= 0 ? '+' : '−'}
                      {Math.abs(entry.amount)}
                    </span>
                    <span className="w-9 shrink-0">
                      {completion && (
                        <button
                          type="button"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-fg/5 hover:text-fg"
                          aria-label={t('ledger.undo', { title: entry.note })}
                          title={t('quests.undoCompletionShort')}
                          onClick={() => void actions.undoCompletion(completion.id)}
                        >
                          <Undo2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
            {ledger.length > historyLimit && (
              <Button
                variant="ghost"
                size="sm"
                className="mt-2"
                onClick={() => setHistoryLimit((limit) => limit + HISTORY_PAGE)}
              >
                {t('common.showMore')}
              </Button>
            )}
          </>
        )}
      </Panel>
    </div>
  );
}
