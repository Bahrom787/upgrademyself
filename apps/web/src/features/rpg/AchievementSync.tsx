import { useEffect, useRef } from 'react';
import { useActions } from '@/data/actions';

/**
 * Lives in the app shell. Once per launch it counts achievements that existing data has
 * already earned — so progress made before this feature existed is not lost — and, when
 * the data has gone weeks without a backup file, leaves a reminder in the notifications.
 */
export function AchievementSync() {
  const actions = useActions();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void actions.syncAchievements();
    void actions.remindAboutBackup();
  }, [actions]);
  return null;
}
