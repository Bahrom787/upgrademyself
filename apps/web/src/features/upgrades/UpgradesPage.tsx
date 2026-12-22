import {
  ATTRIBUTES,
  CUSTOM_UPGRADE_KINDS,
  EMBLEM_IDS,
  formulaFromSettings,
  skillPointHistory,
  UPGRADE_KINDS,
  type Character,
  type Language,
  type Upgrade,
  type UpgradeKind,
} from '@system/core';
import { Check, Lock, Pencil, Plus, RotateCcw, Settings2, Trash2, Zap } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { formatDateTime } from '@/data/format';
import {
  useCharacter,
  useCosmetics,
  usePlayer,
  useSettings,
  useUpgradeCatalog,
  useUpgradePurchases,
  useXpLedger,
} from '@/data/queries';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Emblem, SigilFrame } from '@/ui/Cosmetics';
import { Dialog } from '@/ui/Dialog';
import { Chip, Field, Input, Select, Textarea } from '@/ui/Field';
import { PageHeader, Panel, PanelTitle } from '@/ui/Panel';

const SLOT: Partial<Record<UpgradeKind, keyof Character['cosmetics']>> = {
  title: 'titleId',
  frame: 'frameId',
  accent: 'accentId',
  specialization: 'specializationId',
};

function Preview({ upgrade }: { upgrade: Upgrade }) {
  if (upgrade.kind === 'collectible') return <Emblem id={upgrade.value} size={40} />;
  if (upgrade.kind === 'frame') {
    return (
      <SigilFrame frame={upgrade.value}>
        <span className="block h-9 w-9 rounded-full border border-line" />
      </SigilFrame>
    );
  }
  if (upgrade.kind === 'accent') {
    return (
      <span className="block w-14" data-xp-accent={upgrade.value}>
        <span className="xp-track block !h-2.5">
          <span className="xp-fill block" style={{ width: '70%' }} />
        </span>
      </span>
    );
  }
  return null;
}

function UpgradeDialog({ upgrade, onClose }: { upgrade: Upgrade | null; onClose: () => void }) {
  const { t } = useTranslation();
  const actions = useActions();
  const [kind, setKind] = useState<UpgradeKind>(upgrade?.kind ?? 'title');
  const [name, setName] = useState(upgrade?.name ?? '');
  const [description, setDescription] = useState(upgrade?.description ?? '');
  const [cost, setCost] = useState(String(upgrade?.cost ?? 2));
  const [value, setValue] = useState(upgrade?.value ?? '');
  const [error, setError] = useState(false);
  const locked = upgrade?.builtIn ?? false;

  const options =
    kind === 'specialization' ? ATTRIBUTES : kind === 'collectible' ? EMBLEM_IDS : ([] as const);
  const effectiveValue = (options as readonly string[]).includes(value)
    ? value
    : (options[0] ?? '');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const points = Number.parseInt(cost, 10);
    if (!name.trim() || !(points >= 1 && points <= 50)) return setError(true);
    const saved = await actions.saveUpgrade({
      id: upgrade?.id ?? null,
      kind,
      name,
      description,
      cost: points,
      value: effectiveValue,
    });
    if (saved) onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(upgrade ? 'upgrades.editor.editTitle' : 'upgrades.editor.new')}
      description={locked ? t('upgrades.editor.builtInHint') : t('upgrades.editor.customHint')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="upgrade-form">
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form
        id="upgrade-form"
        onSubmit={(event) => void submit(event)}
        noValidate
        className="grid gap-4"
      >
        {!upgrade && (
          <Field label={t('upgrades.editor.kind')} htmlFor="upgrade-kind">
            <Select
              id="upgrade-kind"
              value={kind}
              onChange={(event) => setKind(event.target.value as UpgradeKind)}
            >
              {CUSTOM_UPGRADE_KINDS.map((id) => (
                <option key={id} value={id}>
                  {t(`upgrades.kind.${id}`)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field
          label={t('upgrades.editor.name')}
          htmlFor="upgrade-name"
          error={error ? t('upgrades.editor.invalid') : undefined}
        >
          <Input
            id="upgrade-name"
            autoFocus
            autoComplete="off"
            maxLength={60}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError(false);
            }}
          />
        </Field>
        <Field label={t('upgrades.editor.description')} htmlFor="upgrade-description">
          <Textarea
            id="upgrade-description"
            rows={2}
            maxLength={300}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('upgrades.editor.cost')} htmlFor="upgrade-cost">
            <Input
              id="upgrade-cost"
              type="number"
              inputMode="numeric"
              min={1}
              max={50}
              value={cost}
              onChange={(event) => {
                setCost(event.target.value);
                setError(false);
              }}
            />
          </Field>
          {!locked && options.length > 0 && (
            <Field
              label={t(
                kind === 'specialization' ? 'upgrades.editor.attribute' : 'upgrades.editor.emblem',
              )}
              htmlFor="upgrade-value"
            >
              <Select
                id="upgrade-value"
                value={effectiveValue}
                onChange={(event) => setValue(event.target.value)}
              >
                {options.map((id) => (
                  <option key={id} value={id}>
                    {kind === 'specialization' ? t(`attribute.${id}`) : t(`upgrades.emblem.${id}`)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
      </form>
    </Dialog>
  );
}

export function UpgradesPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const settings = useSettings();
  const actions = useActions();
  const player = usePlayer();
  const character = useCharacter();
  const catalog = useUpgradeCatalog();
  const purchases = useUpgradePurchases();
  const ledger = useXpLedger();
  const { owned } = useCosmetics();
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<{ upgrade: Upgrade | null } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const { earned, spent, available } = player.skillPoints;
  const history = useMemo(
    () =>
      skillPointHistory(
        ledger,
        purchases,
        formulaFromSettings(settings),
        settings.progression.skillPointsPerLevel,
      ),
    [ledger, purchases, settings],
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('upgrades.title')}
        lead={t('upgrades.lead')}
        actions={
          <>
            <Button aria-pressed={editing} onClick={() => setEditing((value) => !value)}>
              <Settings2 className="h-4 w-4" aria-hidden="true" />
              {t(editing ? 'upgrades.editor.close' : 'upgrades.editor.open')}
            </Button>
            {editing && (
              <Button variant="primary" onClick={() => setDialog({ upgrade: null })}>
                <Plus className="h-5 w-5" aria-hidden="true" />
                {t('upgrades.editor.new')}
              </Button>
            )}
          </>
        }
      />

      <Panel marked className="p-5">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
          <p className="flex items-center gap-2">
            <Zap className="h-6 w-6 text-accent" aria-hidden="true" />
            <span
              className="font-display text-3xl font-semibold tabular-nums"
              data-testid="points-available"
            >
              {available}
            </span>
            <span className="text-muted">{t('upgrades.points.available')}</span>
          </p>
          <p className="text-sm text-muted" data-testid="points-summary">
            {t('upgrades.points.summary', { earned, spent })}
          </p>
          <Button
            className="ml-auto"
            size="sm"
            disabled={owned.size === 0}
            onClick={() => setConfirmReset(true)}
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {t('upgrades.reset.action')}
          </Button>
        </div>
        <p className="mt-3 max-w-[75ch] text-sm text-muted">{t('upgrades.rule')}</p>
        {spent > earned && <p className="mt-2 text-sm text-warn">{t('upgrades.overspent')}</p>}
      </Panel>

      {UPGRADE_KINDS.map((kind) => {
        const items = catalog.filter((upgrade) => upgrade.kind === kind);
        if (items.length === 0) return null;
        const slot = SLOT[kind];
        return (
          <section key={kind} aria-labelledby={`upgrades-${kind}`}>
            <h2 id={`upgrades-${kind}`} className="mb-2 text-base">
              {t(`upgrades.kindPlural.${kind}`)}
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((upgrade) => {
                const isOwned = owned.has(upgrade.id);
                const worn = slot ? character.cosmetics[slot] === upgrade.id : false;
                return (
                  <li key={upgrade.id}>
                    <article
                      className={cn(
                        'sys-window flex h-full flex-col gap-2 p-4',
                        isOwned && 'border-success/50',
                      )}
                      data-testid="upgrade-card"
                      data-owned={isOwned}
                    >
                      <div className="flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <h3 className="break-words font-sans text-base font-medium">
                            {upgrade.name}
                          </h3>
                          {upgrade.description && (
                            <p className="mt-0.5 break-words text-sm text-muted">
                              {upgrade.description}
                            </p>
                          )}
                        </div>
                        <Preview upgrade={upgrade} />
                      </div>
                      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                        {isOwned ? (
                          <Chip tone="success">
                            <Check className="h-3 w-3" aria-hidden="true" />
                            {t('upgrades.owned')}
                          </Chip>
                        ) : (
                          <Chip tone="accent" className="font-display font-semibold tabular-nums">
                            <Zap className="h-3 w-3" aria-hidden="true" />
                            {upgrade.cost}
                          </Chip>
                        )}
                        {!upgrade.builtIn && <Chip>{t('upgrades.custom')}</Chip>}
                        {worn && <Chip tone="primary">{t('upgrades.worn')}</Chip>}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {!isOwned && (
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={upgrade.cost > available}
                            aria-label={t('upgrades.unlockFor', {
                              name: upgrade.name,
                              count: upgrade.cost,
                            })}
                            onClick={() => void actions.purchaseUpgrade(upgrade)}
                          >
                            {upgrade.cost > available ? (
                              <Lock className="h-4 w-4" aria-hidden="true" />
                            ) : null}
                            {t('upgrades.unlock')}
                          </Button>
                        )}
                        {isOwned && slot && (
                          <Button
                            size="sm"
                            variant={worn ? 'outline' : 'primary'}
                            aria-label={t(worn ? 'upgrades.takeOffNamed' : 'upgrades.wearNamed', {
                              name: upgrade.name,
                            })}
                            onClick={() =>
                              void actions.equipUpgrade(slot, worn ? null : upgrade.id)
                            }
                          >
                            {t(worn ? 'upgrades.takeOff' : 'upgrades.wear')}
                          </Button>
                        )}
                        {isOwned && (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={t('upgrades.refundNamed', { name: upgrade.name })}
                            onClick={() => void actions.refundUpgrade(upgrade)}
                          >
                            {t('upgrades.refund')}
                          </Button>
                        )}
                        {editing && (
                          <>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="ml-auto !h-9 !w-9"
                              aria-label={t('upgrades.editor.edit', { name: upgrade.name })}
                              onClick={() => setDialog({ upgrade })}
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            {!upgrade.builtIn && (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="!h-9 !w-9"
                                aria-label={t('upgrades.editor.delete', { name: upgrade.name })}
                                onClick={() => void actions.deleteUpgrade(upgrade)}
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <Panel className="p-5">
        <PanelTitle>{t('upgrades.history.title')}</PanelTitle>
        {history.length === 0 ? (
          <p className="text-sm text-muted">{t('upgrades.history.empty')}</p>
        ) : (
          <ul
            className="flex flex-col divide-y divide-line/60 text-sm"
            data-testid="points-history"
          >
            {history.slice(0, 40).map((event, index) => (
              <li key={`${event.at}-${index}`} className="flex items-baseline gap-3 py-2">
                <span className="min-w-0 flex-1 break-words">
                  {event.kind === 'earned'
                    ? t('upgrades.history.earned', { level: event.level })
                    : t(`upgrades.history.${event.kind}`, { name: event.name })}
                </span>
                <span className="shrink-0 text-xs text-muted">
                  {formatDateTime(event.at, language, settings.timeZone)}
                </span>
                <span
                  className={cn(
                    'w-10 shrink-0 text-right font-display font-semibold tabular-nums',
                    event.amount > 0 ? 'text-success' : 'text-muted',
                  )}
                >
                  {event.amount > 0 ? `+${event.amount}` : event.amount}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {dialog && (
        <UpgradeDialog
          key={dialog.upgrade?.id ?? 'new'}
          upgrade={dialog.upgrade}
          onClose={() => setDialog(null)}
        />
      )}
      <Dialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title={t('upgrades.reset.title')}
        description={t('upgrades.reset.body')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setConfirmReset(false);
                void actions.resetUpgrades();
              }}
            >
              {t('upgrades.reset.confirm')}
            </Button>
          </>
        }
      >
        <p className="tabular-nums">{t('upgrades.reset.count', { count: spent })}</p>
      </Dialog>
    </div>
  );
}
