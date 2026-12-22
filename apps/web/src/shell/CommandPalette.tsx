import * as RadixDialog from '@radix-ui/react-dialog';
import {
  CalendarPlus,
  Maximize,
  Palette,
  Plus,
  ScrollText,
  Search,
  Volume2,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { orderedSections } from '@/app/sections';
import { useActions } from '@/data/actions';
import { useQuests, useSettings } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { fullscreenSupported, toggleFullscreen } from '@/features/appearance/fullscreen';
import { customToTheme, THEMES } from '@/theme/themes';
import { cn } from '@/ui/cn';

type Group = 'go' | 'do' | 'quest' | 'theme';

interface Command {
  id: string;
  group: Group;
  label: string;
  icon: LucideIcon;
  run: () => void;
}

const GROUPS: readonly Group[] = ['do', 'go', 'quest', 'theme'];
const MAX_QUESTS = 6;

function useCommands(): Command[] {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const actions = useActions();
  const settings = useSettings();
  const quests = useQuests();
  const ui = useUi.getState;

  return useMemo(() => {
    const create = (id: string, label: string, run: () => void): Command => ({
      id: `do-${id}`,
      group: 'do',
      label,
      icon: Plus,
      run,
    });
    const commands: Command[] = [
      create('quest', t('palette.newQuest'), () => ui().openQuestEditor()),
      create('habit', t('palette.newHabit'), () => ui().openHabitEditor()),
      create('goal', t('palette.newGoal'), () => ui().openGoalEditor()),
      {
        id: 'do-event',
        group: 'do',
        label: t('palette.newEvent'),
        icon: CalendarPlus,
        run: () => ui().openEventEditor(),
      },
      {
        id: 'do-sound',
        group: 'do',
        label: t(settings.sound.enabled ? 'palette.soundOff' : 'palette.soundOn'),
        icon: Volume2,
        run: () =>
          void actions.saveSettings((current) => ({
            sound: { ...current.sound, enabled: !current.sound.enabled },
          })),
      },
    ];
    if (fullscreenSupported()) {
      commands.push({
        id: 'do-fullscreen',
        group: 'do',
        label: t('palette.fullscreen'),
        icon: Maximize,
        run: () => void toggleFullscreen(),
      });
    }
    for (const section of orderedSections(settings.sidebar.order)) {
      commands.push({
        id: `go-${section.id}`,
        group: 'go',
        label: t(`nav.${section.id}`),
        icon: section.icon,
        run: () => void navigate(section.path),
      });
    }
    for (const quest of quests) {
      if (quest.status === 'completed' || quest.status === 'archived') continue;
      commands.push({
        id: `quest-${quest.id}`,
        group: 'quest',
        label: quest.title,
        icon: ScrollText,
        run: () => ui().openQuestEditor(quest.id),
      });
    }
    const themes = [...THEMES, ...settings.appearance.customThemes.map(customToTheme)];
    for (const theme of themes) {
      commands.push({
        id: `theme-${theme.id}`,
        group: 'theme',
        label: t('palette.theme', { name: theme.name }),
        icon: Palette,
        run: () => void actions.saveSettings({ themeId: theme.id }),
      });
    }
    return commands;
  }, [t, navigate, actions, settings, quests, ui]);
}

/** Matches every word of the query somewhere in the label; a label that starts with it wins. */
function search(commands: readonly Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    // Nothing typed: actions and places. Quests and themes appear once there is a query.
    return commands.filter((command) => command.group === 'do' || command.group === 'go');
  }
  const first = words[0]!;
  const matches = commands
    .filter((command) => {
      const label = command.label.toLowerCase();
      return words.every((word) => label.includes(word));
    })
    .sort(
      (a, b) =>
        Number(b.label.toLowerCase().startsWith(first)) -
        Number(a.label.toLowerCase().startsWith(first)),
    );
  let quests = 0;
  return matches.filter((command) => command.group !== 'quest' || ++quests <= MAX_QUESTS);
}

function Palette_({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const listId = useId();
  const commands = useCommands();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  const results = useMemo(() => {
    const found = search(commands, query);
    // Grouped for display; the flat order is what the arrow keys walk through.
    return GROUPS.flatMap((group) => found.filter((command) => command.group === group));
  }, [commands, query]);
  const current = results[Math.min(active, results.length - 1)];

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [current?.id]);

  const run = (command: Command | undefined) => {
    if (!command) return;
    onClose();
    command.run();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(
        (value) =>
          (Math.min(value, results.length - 1) + step + results.length) %
          Math.max(1, results.length),
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      run(current);
    }
  };

  return (
    <>
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search className="h-5 w-5 shrink-0 text-muted" aria-hidden="true" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={current ? `${listId}-${current.id}` : undefined}
          aria-label={t('palette.label')}
          placeholder={t('palette.placeholder')}
          className="h-14 w-full min-w-0 bg-transparent text-base text-fg placeholder:text-muted/70 focus:outline-none"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div
        ref={list}
        id={listId}
        role="listbox"
        aria-label={t('palette.label')}
        className="max-h-[min(60dvh,26rem)] overflow-y-auto p-2"
      >
        {results.length === 0 && (
          <p className="px-3 py-6 text-center text-sm text-muted">{t('palette.empty')}</p>
        )}
        {GROUPS.map((group) => {
          const items = results.filter((command) => command.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group} role="group" aria-label={t(`palette.group.${group}`)}>
              <p className="px-3 pb-1 pt-2 text-xs text-muted" aria-hidden="true">
                {t(`palette.group.${group}`)}
              </p>
              {items.map((command) => {
                const Icon = command.icon;
                const selected = command.id === current?.id;
                return (
                  <div
                    key={command.id}
                    id={`${listId}-${command.id}`}
                    role="option"
                    aria-selected={selected}
                    className={cn(
                      'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm',
                      selected ? 'bg-primary/15 text-primary' : 'text-fg',
                    )}
                    onPointerMove={() => setActive(results.indexOf(command))}
                    onClick={() => run(command)}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-words">{command.label}</span>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </>
  );
}

/** Ctrl/Cmd+K: go anywhere or start anything without reaching for the menu. */
export function CommandPalette() {
  const { t } = useTranslation();
  const open = useUi((state) => state.paletteOpen);
  const setOpen = useUi((state) => state.setPaletteOpen);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(!useUi.getState().paletteOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setOpen]);

  return (
    <RadixDialog.Root open={open} onOpenChange={setOpen}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="anim-overlay fixed inset-0 z-40 bg-deep/80 backdrop-blur-sm" />
        <RadixDialog.Content
          aria-describedby={undefined}
          className="sys-window sys-window--marked anim-window fixed inset-x-3 top-[10dvh] z-50 mx-auto flex max-w-xl flex-col bg-solid"
          data-testid="command-palette"
        >
          <RadixDialog.Title className="sr-only">{t('palette.label')}</RadixDialog.Title>
          <Palette_ onClose={() => setOpen(false)} />
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
