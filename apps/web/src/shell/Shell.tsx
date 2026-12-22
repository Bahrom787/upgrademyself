import { Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useLocation } from 'react-router';
import { useServices } from '@/app/services';
import { useCosmetics, useRecovering } from '@/data/queries';
import { useNow } from '@/data/use-now';
import { CampaignEditor } from '@/features/campaigns/CampaignEditor';
import { EventEditor } from '@/features/calendar/EventEditor';
import { FocusWatcher } from '@/features/focus/FocusWatcher';
import { HoloBackdrop } from '@/features/appearance/HoloBackdrop';
import { AchievementSync } from '@/features/rpg/AchievementSync';
import { UpdateNotice } from '@/features/settings/AppPanel';
import { CommandPalette } from './CommandPalette';
import { GoalEditor } from '@/features/goals/GoalEditor';
import { HabitEditor } from '@/features/habits/HabitEditor';
import { ProjectEditor } from '@/features/projects/ProjectEditor';
import { QuestEditor } from '@/features/quests/QuestEditor';
import { SkillDetail } from '@/features/skills/SkillDetail';
import { SkillEditor } from '@/features/skills/SkillEditor';
import { Skeleton } from '@/ui/Panel';
import { BottomNav, MobileTopBar } from './MobileNav';
import { Sidebar } from './Sidebar';

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-40 w-full" />
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
      </div>
    </div>
  );
}

export function Shell() {
  const { t } = useTranslation();
  const { storageKind } = useServices();
  const location = useLocation();
  const recovering = useRecovering(useNow());
  const { accent } = useCosmetics();
  useEffect(() => {
    // The unlocked look of the XP bar applies to every bar in the app.
    if (accent) document.documentElement.dataset.xpAccent = accent;
    else delete document.documentElement.dataset.xpAccent;
  }, [accent]);

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[80] focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-on-primary"
      >
        {t('common.skipToContent')}
      </a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileTopBar />
        {storageKind === 'memory' && (
          <p
            role="alert"
            className="border-b border-warn/40 bg-warn/10 px-4 py-2 text-sm text-warn"
          >
            {t('storage.memoryWarning')}
          </p>
        )}
        {recovering && location.pathname !== '/recovery' && (
          <p
            className="border-b border-success/40 bg-success/10 px-4 py-2 text-sm"
            data-testid="recovery-banner"
          >
            {t('recovery.banner')}{' '}
            <Link to="/recovery" className="text-primary underline-offset-4 hover:underline">
              {t('nav.recovery')}
            </Link>
          </p>
        )}
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1320px] flex-1 px-4 pb-28 pt-5 focus:outline-none sm:px-6 lg:px-8 lg:pb-10 lg:pt-8"
        >
          <Suspense fallback={<PageSkeleton />}>
            <div key={location.pathname} className="anim-page">
              <Outlet />
            </div>
          </Suspense>
        </main>
      </div>
      <BottomNav />
      <QuestEditor />
      <SkillDetail />
      <SkillEditor />
      <GoalEditor />
      <CampaignEditor />
      <HabitEditor />
      <EventEditor />
      <ProjectEditor />
      <FocusWatcher />
      <AchievementSync />
      <CommandPalette />
      <UpdateNotice />
      <HoloBackdrop />
    </div>
  );
}
