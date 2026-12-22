import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  SlidersHorizontal,
  Search,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import { moveSection, orderedSections, type Section } from '@/app/sections';
import { useActions } from '@/data/actions';
import { useNotifications, useSettings } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { cn } from '@/ui/cn';
import { BrandMark } from '@/ui/Sigils';

/** Sections that can never be hidden, so the menu can always be restored. */
const PINNED = new Set(['dashboard', 'settings']);

function iconButton(extra?: string): string {
  return cn(
    'inline-flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-fg/10 hover:text-fg disabled:opacity-30',
    extra,
  );
}

export function Sidebar() {
  const { t } = useTranslation();
  const settings = useSettings();
  const actions = useActions();
  const [editing, setEditing] = useState(false);
  const setPaletteOpen = useUi((state) => state.setPaletteOpen);
  const unread = useNotifications().filter((item) => item.readAt === null).length;

  const { collapsed, order, hidden } = settings.sidebar;
  const compact = collapsed && !editing;
  const sections = orderedSections(order);
  const visible = editing ? sections : sections.filter((section) => !hidden.includes(section.id));

  type Sidebar = typeof settings.sidebar;
  /** Derived from the stored value, so quick successive clicks never lose a change. */
  const saveSidebar = (change: (current: Sidebar) => Partial<Sidebar>) =>
    void actions.saveSettings((current) => ({
      sidebar: { ...current.sidebar, ...change(current.sidebar) },
    }));

  const toggleHidden = (section: Section) =>
    saveSidebar((current) => ({
      hidden: current.hidden.includes(section.id)
        ? current.hidden.filter((id) => id !== section.id)
        : [...current.hidden, section.id],
    }));

  return (
    <aside
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-deep/70 backdrop-blur-xl transition-[width] duration-200 lg:flex',
        compact ? 'w-[72px]' : 'w-64',
      )}
      aria-label={t('nav.mainMenu')}
    >
      <div className={cn('flex h-16 items-center gap-3 px-5', compact && 'justify-center px-0')}>
        <BrandMark />
        {!compact && (
          <div className="leading-tight">
            <p className="font-display text-lg font-bold tracking-[0.2em]">SYSTEM</p>
            <p className="text-xs text-muted">Personal Evolution</p>
          </div>
        )}
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <ul className="flex flex-col gap-0.5">
          {visible.map((section, index) => {
            const Icon = section.icon;
            const label = t(`nav.${section.id}`);
            const isHidden = hidden.includes(section.id);
            return (
              <li key={section.id} className="flex items-center gap-1">
                <NavLink
                  to={section.path}
                  end={section.path === '/'}
                  title={compact ? label : undefined}
                  aria-label={compact ? label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'group flex h-10 min-w-0 flex-1 items-center gap-3 rounded-lg px-3 text-sm transition-colors',
                      compact && 'justify-center px-0',
                      isActive
                        ? 'bg-primary/12 text-primary shadow-[inset_2px_0_0_var(--sys-primary)]'
                        : 'text-muted hover:bg-fg/5 hover:text-fg',
                      section.phase !== null && !isActive && 'opacity-60',
                      isHidden && 'line-through opacity-40',
                    )
                  }
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                  {!compact && <span className="truncate">{label}</span>}
                  {!compact && section.phase !== null && !editing && (
                    <Lock className="ml-auto h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                  )}
                  {section.id === 'notifications' && unread > 0 && !editing && (
                    <span
                      className={cn(
                        'rounded-full bg-accent px-1.5 text-xs font-semibold tabular-nums text-on-primary',
                        compact ? 'absolute right-1 top-1' : 'ml-auto',
                      )}
                      data-testid="unread-badge"
                    >
                      {unread > 99 ? '99+' : unread}
                    </span>
                  )}
                </NavLink>
                {editing && (
                  <div className="flex shrink-0">
                    <button
                      type="button"
                      className={iconButton()}
                      disabled={index === 0}
                      aria-label={t('nav.moveUp', { name: label })}
                      onClick={() =>
                        saveSidebar((current) => ({
                          order: moveSection(current.order, section.id, -1),
                        }))
                      }
                    >
                      <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={iconButton()}
                      disabled={index === visible.length - 1}
                      aria-label={t('nav.moveDown', { name: label })}
                      onClick={() =>
                        saveSidebar((current) => ({
                          order: moveSection(current.order, section.id, 1),
                        }))
                      }
                    >
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={iconButton()}
                      disabled={PINNED.has(section.id)}
                      aria-pressed={isHidden}
                      aria-label={t(isHidden ? 'nav.show' : 'nav.hide', { name: label })}
                      onClick={() => toggleHidden(section)}
                    >
                      {isHidden ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-line px-3 pt-3">
        <button
          type="button"
          className={cn(
            'flex h-10 w-full items-center gap-2 rounded-lg border border-line px-3 text-sm text-muted hover:border-primary hover:text-fg',
            compact && 'justify-center px-0',
          )}
          aria-label={compact ? t('palette.open') : undefined}
          title={compact ? t('palette.open') : undefined}
          onClick={() => setPaletteOpen(true)}
        >
          <Search className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          {!compact && (
            <>
              <span className="min-w-0 flex-1 truncate text-left">{t('palette.open')}</span>
              <kbd className="rounded border border-line px-1.5 font-sans text-xs">Ctrl K</kbd>
            </>
          )}
        </button>
      </div>
      <div className={cn('flex items-center gap-1 p-3', compact ? 'flex-col' : 'justify-between')}>
        <button
          type="button"
          className={cn(
            'inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm text-muted hover:bg-fg/5 hover:text-fg',
            editing && 'bg-primary/12 text-primary',
            compact && 'w-10 justify-center px-0',
          )}
          aria-pressed={editing}
          aria-label={compact ? t('nav.customize') : undefined}
          title={compact ? t('nav.customize') : undefined}
          onClick={() => setEditing((value) => !value)}
        >
          <SlidersHorizontal className="h-[18px] w-[18px]" aria-hidden="true" />
          {!compact && (editing ? t('common.done') : t('nav.customize'))}
        </button>
        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-fg/5 hover:text-fg"
          aria-label={t(collapsed ? 'nav.expand' : 'nav.collapse')}
          title={t(collapsed ? 'nav.expand' : 'nav.collapse')}
          onClick={() => {
            setEditing(false);
            saveSidebar((current) => ({ collapsed: !current.collapsed }));
          }}
        >
          {collapsed ? (
            <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="h-[18px] w-[18px]" aria-hidden="true" />
          )}
        </button>
      </div>
    </aside>
  );
}
