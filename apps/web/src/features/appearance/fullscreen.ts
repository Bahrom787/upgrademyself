import { useEffect, useState } from 'react';

/** iPhone Safari and some embedded browsers have no fullscreen for pages. */
export const fullscreenSupported = (): boolean =>
  typeof document !== 'undefined' &&
  typeof document.documentElement.requestFullscreen === 'function' &&
  document.fullscreenEnabled !== false;

export async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    // The browser refused (for example, not from a user gesture). Nothing to undo.
  }
}

export function useFullscreen(): boolean {
  const [active, setActive] = useState(() => Boolean(document.fullscreenElement));
  useEffect(() => {
    const update = (): void => setActive(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  return active;
}
