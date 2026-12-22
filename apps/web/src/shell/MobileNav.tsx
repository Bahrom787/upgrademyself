import { LayoutDashboard, Lock, Menu, Plus, ScrollText, Search, UserRound } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink } from 'react-router';
import { orderedSections } from '@/app/sections';
import { useNotifications, usePlayer, useSettings } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { BrandMark, RankBadge } from '@/ui/Sigils';
import { XpBar } from '@/ui/XpBar';

export function MobileTopBar() {
  const { t } = useTranslation();
  const player = usePlayer();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-deep/80 backdrop-blur-xl lg:hidden">
      <div className="flex h-14 items-center gap-3 px-4">
        <Link to="/" className="flex items-center gap-2" aria-label="SYSTEM">
          <BrandMark size={24} />
          <span className="font-display font-bold tracking-[0.18em]">SYSTEM</span>
        </Link>
        <Link
          to="/profile"
          className="ml-auto flex min-w-0 items-center gap-2 rounded-lg px-1 py-1"
          aria-label={t('nav.profile')}
        >
          <span className="font-display text-sm tabular-nums text-muted">
            {t('player.levelShort', { level: player.progress.level })}
          </span>
          <RankBadge rankId={player.rank.id} className="h-6 min-w-8 text-xs" />
        </Link>
      </div>
      <div className="px-4 pb-2">
        <XpBar progress={player.progress} compact />
      </div>
    </header>
  );
}

const tab =
  'flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] text-muted transition-colors';

export function BottomNav() {
  const { t } = useTranslation();
  const settings = useSettings();
  const unread = useNotifications().filter((item) => item.readAt === null).length;
  const openQuestEditor = useUi((state) => state.openQuestEditor);
  const [menuOpen, setMenuOpen] = useState(false);
  const setPaletteOpen = useUi((state) => state.setPaletteOpen);
  const sections = orderedSections(settings.sidebar.order).filter(
    (section) => !settings.sidebar.hidden.includes(section.id),
  );

  const link = ({ isActive }: { isActive: boolean }) => cn(tab, isActive && 'text-primary');

  return (
    <>
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-deep/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
        aria-label={t('nav.mainMenu')}
      >
        <div className="mx-auto flex h-16 max-w-xl items-stretch px-1">
          <NavLink to="/" end className={link}>
            <LayoutDashboard className="h-5 w-5" aria-hidden="true" />
            <span className="truncate">{t('nav.dashboardShort')}</span>
          </NavLink>
          <NavLink to="/quests" className={link}>
            <ScrollText className="h-5 w-5" aria-hidden="true" />
            <span className="truncate">{t('nav.quests')}</span>
          </NavLink>
          <div className="flex flex-1 items-center justify-center">
            <button
              type="button"
              className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-on-primary shadow-[0_0_calc(20px*var(--sys-glow))_color-mix(in_srgb,var(--sys-primary)_55%,transparent)] active:brightness-90"
              aria-label={t('quests.new')}
              onClick={() => openQuestEditor()}
            >
              <Plus className="h-6 w-6" aria-hidden="true" />
            </button>
          </div>
          <NavLink to="/profile" className={link}>
            <UserRound className="h-5 w-5" aria-hidden="true" />
            <span className="truncate">{t('nav.profileShort')}</span>
          </NavLink>
          <button type="button" className={cn(tab, 'relative')} onClick={() => setMenuOpen(true)}>
            <Menu className="h-5 w-5" aria-hidden="true" />
            {unread > 0 && (
              <span
                className="absolute right-[calc(50%-1.25rem)] top-1.5 h-2.5 w-2.5 rounded-full bg-accent"
                data-testid="unread-dot"
              >
                <span className="sr-only">{t('notifications.unread', { count: unread })}</span>
              </span>
            )}
            <span className="truncate">{t('nav.more')}</span>
          </button>
        </div>
      </nav>

      <Dialog open={menuOpen} onOpenChange={setMenuOpen} title={t('nav.allSections')}>
        <button
          type="button"
          className="mb-3 flex h-11 w-full items-center gap-2 rounded-xl border border-line px-3 text-sm text-muted"
          onClick={() => {
            setMenuOpen(false);
            setPaletteOpen(true);
          }}
        >
          <Search className="h-[18px] w-[18px]" aria-hidden="true" />
          {t('palette.open')}
        </button>
        <ul className="grid grid-cols-2 gap-2 min-[420px]:grid-cols-3">
          {sections.map((section) => {
            const Icon = section.icon;
            return (
              <li key={section.id}>
                <NavLink
                  to={section.path}
                  end={section.path === '/'}
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'relative flex h-20 flex-col items-center justify-center gap-1.5 rounded-xl border border-line px-2 text-center text-xs',
                      isActive ? 'border-primary text-primary' : 'text-fg',
                      section.phase !== null && 'text-muted',
                    )
                  }
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span className="line-clamp-2 leading-tight">{t(`nav.${section.id}`)}</span>
                  {section.phase !== null && (
                    <Lock
                      className="absolute right-2 top-2 h-3 w-3 opacity-70"
                      aria-hidden="true"
                    />
                  )}
                  {section.id === 'notifications' && unread > 0 && (
                    <span className="absolute right-2 top-2 rounded-full bg-accent px-1.5 text-xs font-semibold tabular-nums text-on-primary">
                      {unread > 99 ? '99+' : unread}
                    </span>
                  )}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </Dialog>
    </>
  );
}
