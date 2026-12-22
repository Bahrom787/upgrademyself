import { AVATAR_IDS, classProgress } from '@system/core';
import { Plus, Star, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { useClasses, useLedgerStats, usePlayer } from '@/data/queries';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Input } from '@/ui/Field';
import { Avatar } from '@/ui/Sigils';

export function AvatarPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm text-muted">{t('profile.avatar')}</legend>
      <div className="flex flex-wrap gap-2">
        {AVATAR_IDS.map((id, index) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            aria-label={t('profile.avatarOption', { number: index + 1 })}
            className={cn(
              'rounded-xl border-2 p-1 transition-colors',
              value === id
                ? 'border-primary bg-primary/10'
                : 'border-transparent hover:border-line',
            )}
            onClick={() => onChange(id)}
          >
            <Avatar avatarId={id} size={52} />
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function ClassPicker({ showLevels }: { showLevels?: boolean }) {
  const { t } = useTranslation();
  const { character } = usePlayer();
  const classes = useClasses();
  const stats = useLedgerStats();
  const actions = useActions();
  const [customName, setCustomName] = useState('');

  const toggle = (id: string) =>
    void actions.updateCharacter((current) => {
      const selected = current.classIds.includes(id);
      return {
        classIds: selected
          ? current.classIds.filter((item) => item !== id)
          : [...current.classIds, id],
        primaryClassId: selected && current.primaryClassId === id ? null : current.primaryClassId,
      };
    });

  const addCustom = async () => {
    if (!customName.trim()) return;
    const created = await actions.addCustomClass(customName);
    if (created) {
      setCustomName('');
      await actions.updateCharacter((current) => ({
        classIds: current.classIds.includes(created.id)
          ? current.classIds
          : [...current.classIds, created.id],
      }));
    }
  };

  return (
    <div>
      <ul className="flex flex-wrap gap-2">
        {classes.map((item) => {
          const selected = character.classIds.includes(item.id);
          const primary = character.primaryClassId === item.id;
          return (
            <li
              key={item.id}
              className={cn(
                'inline-flex items-stretch overflow-hidden rounded-full border text-sm transition-colors',
                selected ? 'border-primary bg-primary/10 text-fg' : 'border-line text-muted',
              )}
            >
              <button
                type="button"
                aria-pressed={selected}
                className="inline-flex min-h-10 items-center gap-2 px-3 hover:text-fg"
                onClick={() => toggle(item.id)}
              >
                {item.name}
                {showLevels && selected && (
                  <span className="font-display text-xs tabular-nums text-primary">
                    {t('player.levelShort', {
                      level: classProgress(stats.byClass[item.id] ?? 0).level,
                    })}
                  </span>
                )}
              </button>
              {selected && (
                <button
                  type="button"
                  aria-pressed={primary}
                  aria-label={t('profile.makePrimary', { name: item.name })}
                  title={t(primary ? 'profile.primaryClass' : 'profile.makePrimaryShort')}
                  className={cn(
                    'inline-flex w-9 items-center justify-center border-l border-line/60',
                    primary ? 'text-warn' : 'text-muted hover:text-fg',
                  )}
                  onClick={() => void actions.updateCharacter({ primaryClassId: item.id })}
                >
                  <Star
                    className="h-4 w-4"
                    fill={primary ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                </button>
              )}
              {!item.builtIn && (
                <button
                  type="button"
                  aria-label={t('profile.deleteClass', { name: item.name })}
                  className="inline-flex w-9 items-center justify-center border-l border-line/60 text-muted hover:text-danger"
                  onClick={() => void actions.deleteCustomClass(item.id)}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {/* Not a <form>: this picker is also used inside the onboarding form. */}
      <div className="mt-3 flex max-w-sm gap-2">
        <Input
          value={customName}
          maxLength={40}
          placeholder={t('profile.customClassPlaceholder')}
          aria-label={t('profile.customClassPlaceholder')}
          onChange={(event) => setCustomName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void addCustom();
            }
          }}
        />
        <Button disabled={!customName.trim()} onClick={() => void addCustom()}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('common.add')}
        </Button>
      </div>
    </div>
  );
}
