import * as RadixDialog from '@radix-ui/react-dialog';
import { useTranslation } from 'react-i18next';
import { useUi } from '@/data/ui-store';
import { Button } from './Button';
import { RankBadge } from './Sigils';

/** Full-screen LEVEL UP window. Animations collapse to a plain fade when motion is reduced. */
export function LevelUpOverlay() {
  const { t } = useTranslation();
  const event = useUi((state) => state.levelUp);
  const close = useUi((state) => state.closeLevelUp);
  const rankChanged = event !== null && event.rankFrom !== event.rankTo;

  return (
    <RadixDialog.Root open={event !== null} onOpenChange={(open) => !open && close()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="anim-overlay fixed inset-0 z-[70] bg-deep/90 backdrop-blur-md" />
        <RadixDialog.Content
          className="fixed inset-0 z-[71] flex flex-col items-center justify-center gap-6 overflow-hidden p-6 text-center focus:outline-none"
          aria-describedby={undefined}
          data-testid="level-up"
        >
          {event && (
            <>
              <div
                className="relative flex h-44 w-44 items-center justify-center"
                aria-hidden="true"
              >
                <span className="anim-ring absolute inset-0 rounded-full border-2 border-primary" />
                <span
                  className="anim-ring absolute inset-0 rounded-full border-2 border-accent"
                  style={{ animationDelay: '180ms' }}
                />
                <span className="anim-pop glow-text font-display text-8xl font-bold tabular-nums">
                  {event.to}
                </span>
              </div>
              <div>
                <RadixDialog.Title className="glow-text font-display text-4xl font-bold tracking-[0.18em] text-primary sm:text-5xl">
                  LEVEL UP
                </RadixDialog.Title>
                <p className="mt-3 text-lg text-fg">
                  {t('levelUp.reached', { from: event.from, to: event.to })}
                </p>
              </div>
              <ul className="flex flex-col items-center gap-2 text-fg">
                {event.skillPoints > 0 && (
                  <li>{t('levelUp.skillPoints', { count: event.skillPoints })}</li>
                )}
                {rankChanged && (
                  <li className="flex items-center gap-2">
                    {t('levelUp.newRank')} <RankBadge rankId={event.rankFrom} />
                    <span aria-hidden="true">→</span>
                    <RankBadge rankId={event.rankTo} />
                  </li>
                )}
              </ul>
              <Button variant="primary" onClick={close} autoFocus>
                {t('levelUp.continue')}
              </Button>
            </>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
