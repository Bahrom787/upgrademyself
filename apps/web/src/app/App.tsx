import type { AppSettings } from '@system/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router';
import { useSettings } from '@/data/queries';
import { Onboarding } from '@/features/onboarding/Onboarding';
import i18n from '@/i18n';
import { Shell } from '@/shell/Shell';
import { applyTheme, resolveTheme } from '@/theme/themes';
import { LevelUpOverlay } from '@/ui/LevelUpOverlay';
import { BrandMark } from '@/ui/Sigils';
import { Toasts } from '@/ui/Toasts';
import { SECTIONS } from './sections';
import { loadServices, ServicesContext, type Services } from './services';

const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((module) => ({
    default: module.DashboardPage,
  })),
);
const ProfilePage = lazy(() =>
  import('@/features/profile/ProfilePage').then((module) => ({ default: module.ProfilePage })),
);
const QuestsPage = lazy(() =>
  import('@/features/quests/QuestsPage').then((module) => ({ default: module.QuestsPage })),
);
const SkillsPage = lazy(() =>
  import('@/features/skills/SkillsPage').then((module) => ({ default: module.SkillsPage })),
);
const GoalsPage = lazy(() =>
  import('@/features/goals/GoalsPage').then((module) => ({ default: module.GoalsPage })),
);
const CampaignsPage = lazy(() =>
  import('@/features/campaigns/CampaignsPage').then((module) => ({
    default: module.CampaignsPage,
  })),
);
const CampaignPage = lazy(() =>
  import('@/features/campaigns/CampaignPage').then((module) => ({ default: module.CampaignPage })),
);
const CalendarPage = lazy(() =>
  import('@/features/calendar/CalendarPage').then((module) => ({ default: module.CalendarPage })),
);
const ProjectsPage = lazy(() =>
  import('@/features/projects/ProjectsPage').then((module) => ({ default: module.ProjectsPage })),
);
const ProjectPage = lazy(() =>
  import('@/features/projects/ProjectPage').then((module) => ({ default: module.ProjectPage })),
);
const LibraryPage = lazy(() =>
  import('@/features/library/LibraryPage').then((module) => ({ default: module.LibraryPage })),
);
const KnowledgePage = lazy(() =>
  import('@/features/knowledge/KnowledgePage').then((module) => ({
    default: module.KnowledgePage,
  })),
);
const JournalPage = lazy(() =>
  import('@/features/journal/JournalPage').then((module) => ({ default: module.JournalPage })),
);
const AchievementsPage = lazy(() =>
  import('@/features/rpg/AchievementsPage').then((module) => ({
    default: module.AchievementsPage,
  })),
);
const NotificationsPage = lazy(() =>
  import('@/features/rpg/NotificationsPage').then((module) => ({
    default: module.NotificationsPage,
  })),
);
const ChallengesPage = lazy(() =>
  import('@/features/rpg/ChallengesPage').then((module) => ({ default: module.ChallengesPage })),
);
const BossesPage = lazy(() =>
  import('@/features/rpg/BossesPage').then((module) => ({ default: module.BossesPage })),
);
const ShopPage = lazy(() =>
  import('@/features/rpg/ShopPage').then((module) => ({ default: module.ShopPage })),
);
const InventoryPage = lazy(() =>
  import('@/features/rpg/ShopPage').then((module) => ({ default: module.InventoryPage })),
);
const AnalyticsPage = lazy(() =>
  import('@/features/analytics/AnalyticsPage').then((module) => ({
    default: module.AnalyticsPage,
  })),
);
const AiPage = lazy(() =>
  import('@/features/ai/AiPage').then((module) => ({ default: module.AiPage })),
);
const UpgradesPage = lazy(() =>
  import('@/features/upgrades/UpgradesPage').then((module) => ({ default: module.UpgradesPage })),
);
const HabitsPage = lazy(() =>
  import('@/features/habits/HabitsPage').then((module) => ({ default: module.HabitsPage })),
);
const FocusPage = lazy(() =>
  import('@/features/focus/FocusPage').then((module) => ({ default: module.FocusPage })),
);
const RecoveryPage = lazy(() =>
  import('@/features/recovery/RecoveryPage').then((module) => ({ default: module.RecoveryPage })),
);
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((module) => ({ default: module.SettingsPage })),
);
const LockedPage = lazy(() =>
  import('@/features/locked/LockedPage').then((module) => ({ default: module.LockedPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Local data: it only changes through our own actions (which invalidate), or in
      // another tab (picked up when this one regains focus).
      staleTime: Number.POSITIVE_INFINITY,
      refetchOnWindowFocus: 'always',
      retry: false,
    },
  },
});

function Splash({ message }: { message?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center">
      <BrandMark size={56} />
      {message ? (
        <p role="alert" className="max-w-md text-muted">
          {message}
        </p>
      ) : (
        <p className="anim-pulse font-display tracking-[0.22em] text-muted">SYSTEM</p>
      )}
    </div>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    console.error(error);
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <BrandMark size={56} />
        <p className="font-display text-xl">{i18n.t('error.title')}</p>
        <p className="max-w-md text-muted">{i18n.t('error.body')}</p>
        <button
          type="button"
          className="h-11 rounded-lg bg-primary px-4 font-semibold text-on-primary"
          onClick={() => window.location.reload()}
        >
          {i18n.t('error.reload')}
        </button>
      </div>
    );
  }
}

/** Mirrors saved settings onto the document: theme, language, motion. */
function useApplySettings(settings: AppSettings): void {
  const { customThemes, backdrop } = settings.appearance;
  useEffect(() => {
    applyTheme(resolveTheme(settings.themeId, customThemes));
  }, [settings.themeId, customThemes]);

  useEffect(() => {
    document.documentElement.dataset.backdrop = backdrop;
  }, [backdrop]);

  useEffect(() => {
    document.documentElement.lang = settings.language;
    if (i18n.language !== settings.language) void i18n.changeLanguage(settings.language);
  }, [settings.language]);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = (): void => {
      document.documentElement.dataset.motion =
        settings.motion === 'full' && query.matches ? 'reduced' : settings.motion;
    };
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, [settings.motion]);
}

function Root() {
  const settings = useSettings();
  useApplySettings(settings);

  if (!settings.onboardingCompleted) return <Onboarding />;

  return (
    <HashRouter>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<DashboardPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="quests" element={<QuestsPage />} />
          <Route path="skills" element={<SkillsPage />} />
          <Route path="goals" element={<GoalsPage />} />
          <Route path="habits" element={<HabitsPage />} />
          <Route path="upgrades" element={<UpgradesPage />} />
          <Route path="ai" element={<AiPage />} />
          <Route path="analytics" element={<AnalyticsPage />} />
          <Route path="achievements" element={<AchievementsPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="challenges" element={<ChallengesPage />} />
          <Route path="bosses" element={<BossesPage />} />
          <Route path="shop" element={<ShopPage />} />
          <Route path="inventory" element={<InventoryPage />} />
          <Route path="library" element={<LibraryPage />} />
          <Route path="knowledge" element={<KnowledgePage />} />
          <Route path="journal" element={<JournalPage />} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/:id" element={<ProjectPage />} />
          <Route path="focus" element={<FocusPage />} />
          <Route path="recovery" element={<RecoveryPage />} />
          <Route path="campaigns" element={<CampaignsPage />} />
          <Route path="campaigns/:id" element={<CampaignPage />} />
          <Route path="settings" element={<SettingsPage />} />
          {SECTIONS.filter((section) => section.phase !== null).map((section) => (
            <Route
              key={section.id}
              path={section.path.slice(1)}
              element={<LockedPage section={section} />}
            />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}

export function App() {
  const [services, setServices] = useState<Services | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    loadServices().then(
      (loaded) => active && setServices(loaded),
      (error: unknown) => {
        console.error(error);
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  if (failed) return <Splash message={i18n.t('error.storage')} />;
  if (!services) return <Splash />;

  return (
    <ErrorBoundary>
      <ServicesContext.Provider value={services}>
        <QueryClientProvider client={queryClient}>
          <Suspense fallback={<Splash />}>
            <Root />
          </Suspense>
          <Toasts />
          <LevelUpOverlay />
        </QueryClientProvider>
      </ServicesContext.Provider>
    </ErrorBoundary>
  );
}
