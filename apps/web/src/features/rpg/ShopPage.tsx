import { REWARD_IDEAS, type Language, type ShopItem } from '@system/core';
import { Coins, Pencil, Plus, Trash2, Undo2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useActions } from '@/data/actions';
import { formatDateTime, formatNumber } from '@/data/format';
import { useCharacter, useInventory, useSettings, useShopItems } from '@/data/queries';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Chip, Field, Input, Textarea } from '@/ui/Field';
import { EmptyState, PageHeader, Panel, PanelTitle } from '@/ui/Panel';

function Balance() {
  const { t, i18n } = useTranslation();
  const character = useCharacter();
  return (
    <Panel marked className="flex flex-wrap items-center gap-x-6 gap-y-2 p-5">
      <p className="flex items-center gap-2">
        <Coins className="h-6 w-6 text-warn" aria-hidden="true" />
        <span
          className="font-display text-3xl font-semibold tabular-nums"
          data-testid="shop-balance"
        >
          {formatNumber(character.credits, i18n.language as Language)}
        </span>
        <span className="text-muted">System Credits</span>
      </p>
      <p className="max-w-[60ch] text-sm text-muted">{t('shop.rule')}</p>
    </Panel>
  );
}

function ItemDialog({
  item,
  presetName,
  onClose,
}: {
  item: ShopItem | null;
  presetName: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const actions = useActions();
  const [name, setName] = useState(item?.name ?? presetName);
  const [description, setDescription] = useState(item?.description ?? '');
  const [price, setPrice] = useState(String(item?.price ?? 50));
  const [error, setError] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const cost = Number.parseInt(price, 10);
    if (!name.trim() || !(cost >= 1 && cost <= 100_000)) return setError(true);
    if (await actions.saveShopItem(item?.id ?? null, { name, description, price: cost })) onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(item ? 'shop.editTitle' : 'shop.new')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="shop-form">
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form
        id="shop-form"
        onSubmit={(event) => void submit(event)}
        noValidate
        className="grid gap-4"
      >
        <Field
          label={t('shop.form.name')}
          htmlFor="shop-name"
          error={error ? t('shop.form.invalid') : undefined}
        >
          <Input
            id="shop-name"
            autoFocus
            maxLength={80}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError(false);
            }}
          />
        </Field>
        <Field label={t('projects.form.description')} htmlFor="shop-description">
          <Textarea
            id="shop-description"
            rows={2}
            maxLength={300}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <Field label={t('shop.form.price')} htmlFor="shop-price" hint={t('shop.form.priceHint')}>
          <Input
            id="shop-price"
            type="number"
            inputMode="numeric"
            min={1}
            value={price}
            onChange={(event) => setPrice(event.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}

export function ShopPage() {
  const { t } = useTranslation();
  const actions = useActions();
  const items = useShopItems();
  const { credits } = useCharacter();
  const [dialog, setDialog] = useState<{ item: ShopItem | null; name: string } | null>(null);
  const icon =
    'inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-fg/5 hover:text-fg';

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('nav.shop')}
        lead={t('shop.lead')}
        actions={
          <>
            <Link
              to="/inventory"
              className="inline-flex h-11 items-center rounded-[calc(var(--sys-radius)*0.7)] border border-line px-4 hover:border-primary hover:text-primary"
            >
              {t('nav.inventory')}
            </Link>
            <Button variant="primary" onClick={() => setDialog({ item: null, name: '' })}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t('shop.new')}
            </Button>
          </>
        }
      />
      <Balance />
      {items.length === 0 ? (
        <>
          <EmptyState title={t('shop.empty.title')} hint={t('shop.empty.hint')} />
          <ul className="flex flex-wrap justify-center gap-2">
            {REWARD_IDEAS.map((id) => (
              <li key={id}>
                <Button
                  size="sm"
                  onClick={() => setDialog({ item: null, name: t(`shop.idea.${id}`) })}
                >
                  {t(`shop.idea.${id}`)}
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="shop-list">
          {items.map((item) => (
            <li key={item.id}>
              <article
                className="sys-window flex h-full flex-col gap-2 p-4"
                data-testid="shop-item"
              >
                <div className="flex items-start gap-1">
                  <h2 className="min-w-0 flex-1 break-words font-sans text-base font-medium">
                    {item.name}
                  </h2>
                  <button
                    type="button"
                    className={icon}
                    aria-label={t('shop.edit', { name: item.name })}
                    onClick={() => setDialog({ item, name: '' })}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={cn(icon, 'hover:bg-danger/10 hover:text-danger')}
                    aria-label={t('shop.delete', { name: item.name })}
                    onClick={() => void actions.deleteShopItem(item.id)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                {item.description && (
                  <p className="break-words text-sm text-muted">{item.description}</p>
                )}
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                  <Chip tone="warn" className="font-display font-semibold tabular-nums">
                    <Coins className="h-3 w-3" aria-hidden="true" />
                    {item.price}
                  </Chip>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={item.price > credits}
                    aria-label={t('shop.buyNamed', { name: item.name })}
                    onClick={() => void actions.buyShopItem(item)}
                  >
                    {t('shop.buy')}
                  </Button>
                  {item.price > credits && (
                    <span className="text-sm tabular-nums text-muted">
                      {t('shop.missing', { count: item.price - credits })}
                    </span>
                  )}
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
      {dialog && (
        <ItemDialog
          key={dialog.item?.id ?? `new-${dialog.name}`}
          item={dialog.item}
          presetName={dialog.name}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

export function InventoryPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const settings = useSettings();
  const actions = useActions();
  const inventory = useInventory();
  const owned = inventory.filter((item) => !item.usedAt && !item.refundedAt);
  const past = inventory.filter((item) => item.usedAt || item.refundedAt);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('nav.inventory')}
        lead={t('inventory.lead')}
        actions={
          <Link
            to="/shop"
            className="inline-flex h-11 items-center rounded-[calc(var(--sys-radius)*0.7)] border border-line px-4 hover:border-primary hover:text-primary"
          >
            {t('nav.shop')}
          </Link>
        }
      />
      <Balance />
      {owned.length === 0 ? (
        <EmptyState title={t('inventory.empty.title')} hint={t('inventory.empty.hint')} />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="inventory-list">
          {owned.map((item) => (
            <li key={item.id}>
              <article
                className="sys-window flex h-full flex-col gap-2 p-4"
                data-testid="inventory-item"
              >
                <h2 className="break-words font-sans text-base font-medium">{item.name}</h2>
                <p className="text-sm text-muted">
                  {formatDateTime(item.purchasedAt, language, settings.timeZone)}
                </p>
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="primary"
                    aria-label={t('inventory.useNamed', { name: item.name })}
                    onClick={() => void actions.useInventoryItem(item.id)}
                  >
                    {t('inventory.use')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t('inventory.refundNamed', { name: item.name })}
                    onClick={() => void actions.refundInventoryItem(item.id)}
                  >
                    <Undo2 className="h-4 w-4" aria-hidden="true" />
                    {t('inventory.refund', { count: item.price })}
                  </Button>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
      {past.length > 0 && (
        <Panel className="p-5">
          <PanelTitle>{t('inventory.history')}</PanelTitle>
          <ul
            className="flex flex-col divide-y divide-line/60 text-sm"
            data-testid="inventory-history"
          >
            {past.slice(0, 40).map((item) => (
              <li key={item.id} className="flex items-baseline gap-3 py-2">
                <span className="min-w-0 flex-1 break-words">{item.name}</span>
                <span className="shrink-0 text-muted">
                  {t(item.usedAt ? 'inventory.used' : 'inventory.refunded')}
                </span>
                <span className="shrink-0 text-xs text-muted">
                  {formatDateTime(
                    item.usedAt ?? item.refundedAt ?? item.purchasedAt,
                    language,
                    settings.timeZone,
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
