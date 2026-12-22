import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation } from 'react-router';
import { useServices } from '@/app/services';
import { CampaignEditor } from '@/features/campaigns/CampaignEditor';
import { GoalEditor } from '@/features/goals/GoalEditor';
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
    </div>
  );
}
