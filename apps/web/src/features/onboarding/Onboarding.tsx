import { LANGUAGES, type Language } from '@system/core';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { useCharacter, useSettings } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { AvatarPicker, ClassPicker } from '@/features/profile/pickers';
import { ThemePicker } from '@/features/settings/ThemePicker';
import { LANGUAGE_NAMES } from '@/i18n';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Field, Input, Select } from '@/ui/Field';
import { Panel } from '@/ui/Panel';
import { BrandMark } from '@/ui/Sigils';

const BOOT_LINES = ['SYSTEM INITIALIZING', 'PROFILE CREATION', 'SYSTEM READY'] as const;
const BOOT_STEP_MS = 750;
const STEPS = ['identity', 'classes', 'theme', 'ready'] as const;

function BootSequence({ onDone }: { onDone: () => void }) {
  const { motion } = useSettings();
  const [shown, setShown] = useState(motion === 'off' ? BOOT_LINES.length : 1);

  useEffect(() => {
    if (shown >= BOOT_LINES.length) {
      const timer = window.setTimeout(onDone, motion === 'off' ? 0 : BOOT_STEP_MS);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => setShown((count) => count + 1), BOOT_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [shown, motion, onDone]);

  return (
    <div className="flex flex-col items-center gap-8" data-testid="boot">
      <BrandMark size={72} />
      <ol className="flex flex-col gap-3" aria-live="polite">
        {BOOT_LINES.slice(0, shown).map((line, index) => (
          <li
            key={line}
            className={cn(
              'anim-boot font-display text-lg tracking-[0.22em] sm:text-2xl',
              index === BOOT_LINES.length - 1 ? 'glow-text text-primary' : 'text-muted',
            )}
          >
            {line}
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * First-run setup. Every step is optional and the whole flow can be skipped;
 * everything set here can be changed later in Profile and Settings.
 */
export function Onboarding() {
  const { t } = useTranslation();
  const settings = useSettings();
  const character = useCharacter();
  const actions = useActions();
  const openQuestEditor = useUi((state) => state.openQuestEditor);
  const [booted, setBooted] = useState(false);
  const [step, setStep] = useState(0);
  const [name, setName] = useState(character.name);
  const [nickname, setNickname] = useState(character.nickname);
  const [avatarId, setAvatarId] = useState(character.avatarId);

  const current = STEPS[step] ?? 'ready';
  const saveIdentity = () => actions.updateCharacter({ name, nickname, avatarId });

  const finish = async (createQuest: boolean) => {
    await saveIdentity();
    await actions.saveSettings({ onboardingCompleted: true });
    if (createQuest) openQuestEditor();
  };

  const next = async (event?: FormEvent) => {
    event?.preventDefault();
    if (current === 'identity') await saveIdentity();
    setStep((value) => Math.min(value + 1, STEPS.length - 1));
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-8">
      {!booted ? (
        <BootSequence onDone={() => setBooted(true)} />
      ) : (
        <Panel marked className="anim-window w-full max-w-2xl p-5 sm:p-7" data-testid="onboarding">
          <div className="mb-5 flex items-center justify-between gap-3">
            <p className="text-sm text-muted" aria-live="polite">
              {t('onboarding.step', { current: step + 1, total: STEPS.length })}
            </p>
            <div className="flex gap-1.5" aria-hidden="true">
              {STEPS.map((id, index) => (
                <span
                  key={id}
                  className={cn('h-1.5 w-8 rounded-full', index <= step ? 'bg-primary' : 'bg-line')}
                />
              ))}
            </div>
          </div>

          <form onSubmit={(event) => void next(event)} className="grid gap-5">
            {current === 'identity' && (
              <>
                <div>
                  <h1 className="text-2xl">{t('onboarding.identity.title')}</h1>
                  <p className="mt-1 text-muted">{t('onboarding.identity.lead')}</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t('profile.name')} htmlFor="onboarding-name">
                    <Input
                      id="onboarding-name"
                      autoFocus
                      autoComplete="off"
                      maxLength={60}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </Field>
                  <Field label={t('profile.nickname')} htmlFor="onboarding-nickname">
                    <Input
                      id="onboarding-nickname"
                      autoComplete="off"
                      maxLength={40}
                      value={nickname}
                      onChange={(event) => setNickname(event.target.value)}
                    />
                  </Field>
                  <Field label={t('settings.language')} htmlFor="onboarding-language">
                    <Select
                      id="onboarding-language"
                      value={settings.language}
                      onChange={(event) =>
                        void actions.saveSettings({ language: event.target.value as Language })
                      }
                    >
                      {LANGUAGES.map((language) => (
                        <option key={language} value={language}>
                          {LANGUAGE_NAMES[language]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <AvatarPicker value={avatarId} onChange={setAvatarId} />
              </>
            )}

            {current === 'classes' && (
              <>
                <div>
                  <h1 className="text-2xl">{t('onboarding.classes.title')}</h1>
                  <p className="mt-1 text-muted">{t('profile.classesHint')}</p>
                </div>
                <ClassPicker />
              </>
            )}

            {current === 'theme' && (
              <>
                <div>
                  <h1 className="text-2xl">{t('onboarding.theme.title')}</h1>
                  <p className="mt-1 text-muted">{t('onboarding.theme.lead')}</p>
                </div>
                <ThemePicker
                  value={settings.themeId}
                  onChange={(themeId) => void actions.saveSettings({ themeId })}
                />
              </>
            )}

            {current === 'ready' && (
              <div>
                <h1 className="glow-text text-2xl text-primary">{t('onboarding.ready.title')}</h1>
                <p className="mt-2 max-w-[56ch] text-muted">{t('onboarding.ready.lead')}</p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
              <Button variant="ghost" onClick={() => void finish(false)}>
                {t(current === 'ready' ? 'onboarding.toDashboard' : 'onboarding.skip')}
              </Button>
              <div className="flex gap-2">
                {step > 0 && (
                  <Button onClick={() => setStep((value) => value - 1)}>{t('common.back')}</Button>
                )}
                {current === 'ready' ? (
                  <Button variant="primary" onClick={() => void finish(true)}>
                    {t('onboarding.firstQuest')}
                  </Button>
                ) : (
                  <Button variant="primary" type="submit">
                    {t('common.next')}
                  </Button>
                )}
              </div>
            </div>
          </form>
        </Panel>
      )}
    </div>
  );
}
