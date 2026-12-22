import { useEffect, useRef } from 'react';
import { useActions } from '@/data/actions';

/**
 * Lives in the app shell. Once per launch it counts achievements that existing data has
 * already earned — so progress made before this feature existed is not lost.
 */
export function AchievementSync() {
  const actions = useActions();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void actions.syncAchievements();
  }, [actions]);
  return null;
}
