import {
  BarChart3,
  BookOpen,
  Bot,
  Calendar,
  FolderGit2,
  Gem,
  HeartPulse,
  LayoutDashboard,
  Library,
  type LucideIcon,
  Map as MapIcon,
  Bell,
  NotebookPen,
  Package,
  Repeat,
  ScrollText,
  Settings,
  Share2,
  Skull,
  Swords,
  Target,
  Timer,
  Trophy,
  UserRound,
} from 'lucide-react';

export interface Section {
  id: string;
  path: string;
  icon: LucideIcon;
  /** Roadmap phase in which the section becomes available; null = available now. */
  phase: number | null;
}

/** All 23 sections, in their default order. */
export const SECTIONS: readonly Section[] = [
  { id: 'dashboard', path: '/', icon: LayoutDashboard, phase: null },
  { id: 'profile', path: '/profile', icon: UserRound, phase: null },
  { id: 'quests', path: '/quests', icon: ScrollText, phase: null },
  { id: 'skills', path: '/skills', icon: Share2, phase: null },
  { id: 'campaigns', path: '/campaigns', icon: MapIcon, phase: null },
  { id: 'goals', path: '/goals', icon: Target, phase: null },
  { id: 'habits', path: '/habits', icon: Repeat, phase: null },
  { id: 'calendar', path: '/calendar', icon: Calendar, phase: null },
  { id: 'challenges', path: '/challenges', icon: Swords, phase: null },
  { id: 'bosses', path: '/bosses', icon: Skull, phase: null },
  { id: 'inventory', path: '/inventory', icon: Package, phase: null },
  { id: 'shop', path: '/shop', icon: Gem, phase: null },
  { id: 'achievements', path: '/achievements', icon: Trophy, phase: null },
  { id: 'focus', path: '/focus', icon: Timer, phase: null },
  { id: 'projects', path: '/projects', icon: FolderGit2, phase: null },
  { id: 'library', path: '/library', icon: Library, phase: null },
  { id: 'knowledge', path: '/knowledge', icon: BookOpen, phase: null },
  { id: 'journal', path: '/journal', icon: NotebookPen, phase: null },
  { id: 'analytics', path: '/analytics', icon: BarChart3, phase: null },
  { id: 'recovery', path: '/recovery', icon: HeartPulse, phase: null },
  { id: 'ai', path: '/ai', icon: Bot, phase: null },
  { id: 'notifications', path: '/notifications', icon: Bell, phase: null },
  { id: 'settings', path: '/settings', icon: Settings, phase: null },
];

/** Applies the user's saved order; unknown ids are dropped, new sections appended. */
export function orderedSections(order: readonly string[]): Section[] {
  const byId = new Map(SECTIONS.map((section) => [section.id, section]));
  const result: Section[] = [];
  for (const id of order) {
    const section = byId.get(id);
    if (section) {
      result.push(section);
      byId.delete(id);
    }
  }
  return [...result, ...byId.values()];
}

/** Moves a section one step up or down and returns the complete new order. */
export function moveSection(order: readonly string[], id: string, direction: -1 | 1): string[] {
  const ids = orderedSections(order).map((section) => section.id);
  const index = ids.indexOf(id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= ids.length) return ids;
  [ids[index], ids[target]] = [ids[target]!, ids[index]!];
  return ids;
}
