import { create } from 'zustand';

/** Chrome's install prompt event; not in the standard DOM typings. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaState {
  /** false in browsers without service workers, in dev mode and inside desktop/mobile shells. */
  supported: boolean;
  /** Every file is stored on the device: the app opens without a network. */
  offlineReady: boolean;
  /** A newer version is downloaded and waits for the person's go-ahead. */
  updateReady: boolean;
  canInstall: boolean;
  /** Already running as an installed app. */
  installed: boolean;
  /**
   * The browser promised not to clear the data on its own when space runs low.
   * null — the browser cannot say.
   */
  persisted: boolean | null;
  /** Asks the browser for that promise. Some browsers show a prompt, some decide silently. */
  requestPersistence: () => Promise<void>;
  applyUpdate: () => void;
  install: () => Promise<void>;
}

let waiting: ServiceWorker | null = null;
let installPrompt: InstallPromptEvent | null = null;

export const usePwa = create<PwaState>((set) => ({
  supported: false,
  offlineReady: false,
  updateReady: false,
  canInstall: false,
  installed: false,
  persisted: null,
  requestPersistence: async () => {
    if (!navigator.storage?.persist) return;
    set({ persisted: await navigator.storage.persist() });
  },
  applyUpdate: () => waiting?.postMessage('skip-waiting'),
  install: async () => {
    if (!installPrompt) return;
    const prompt = installPrompt;
    installPrompt = null;
    set({ canInstall: false });
    await prompt.prompt();
    await prompt.userChoice;
  },
}));

const insideShell = (): boolean =>
  '__TAURI_INTERNALS__' in window || 'Capacitor' in window || !location.protocol.startsWith('http');

/** Registers the service worker of a production web build. Safe to call once at start. */
export function startPwa(): void {
  const standalone = window.matchMedia('(display-mode: standalone)').matches;
  usePwa.setState({ installed: standalone });
  window.addEventListener('beforeinstallprompt', (event) => {
    // Kept for the "Install" button in settings instead of the browser's own banner.
    event.preventDefault();
    installPrompt = event as InstallPromptEvent;
    usePwa.setState({ canInstall: true });
  });
  window.addEventListener('appinstalled', () =>
    usePwa.setState({ canInstall: false, installed: true }),
  );

  void navigator.storage
    ?.persisted?.()
    .then((persisted) => usePwa.setState({ persisted }))
    .catch(() => undefined);

  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || insideShell()) return;
  usePwa.setState({ supported: true });

  const watch = (worker: ServiceWorker | null): void => {
    if (!worker) return;
    const check = (): void => {
      // "installed" with an active controller means: a new version is ready and waiting.
      if (worker.state === 'installed' && navigator.serviceWorker.controller) {
        waiting = worker;
        usePwa.setState({ updateReady: true });
      }
    };
    check();
    worker.addEventListener('statechange', check);
  };

  let reloading = false;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // The first worker taking control is not an update — only reload after "Update".
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });

  void navigator.serviceWorker
    .register('./sw.js')
    .then((registration) => {
      watch(registration.waiting);
      registration.addEventListener('updatefound', () => watch(registration.installing));
      return navigator.serviceWorker.ready;
    })
    .then(() => usePwa.setState({ offlineReady: true }))
    .catch(() => usePwa.setState({ supported: false }));
}
