import { CloudOff, Download, RefreshCw, ShieldCheck } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { usePwa } from '@/data/pwa-store';
import { useUi } from '@/data/ui-store';
import { Button } from '@/ui/Button';
import { Panel, PanelTitle } from '@/ui/Panel';

/** Says once that a new version is waiting. Lives in the shell. */
export function UpdateNotice() {
  const { t } = useTranslation();
  const updateReady = usePwa((state) => state.updateReady);
  const pushToast = useUi((state) => state.pushToast);
  useEffect(() => {
    if (updateReady) {
      pushToast({
        kind: 'info',
        title: t('app.updateReady'),
        body: t('app.updateHint'),
        durationMs: 12_000,
      });
    }
  }, [updateReady, pushToast, t]);
  return null;
}

/** Working without a network, installing as an app, applying an update. */
export function AppPanel() {
  const { t } = useTranslation();
  const pwa = usePwa();
  return (
    <Panel className="p-5" data-testid="app-panel">
      <PanelTitle>{t('app.title')}</PanelTitle>
      <p className="flex items-start gap-2" data-testid="offline-status">
        <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <span>
          {!pwa.supported
            ? t('app.offline.unsupported')
            : pwa.offlineReady
              ? t('app.offline.ready')
              : t('app.offline.preparing')}
        </span>
      </p>
      <p className="mt-1.5 text-sm text-muted">{t('app.offline.hint')}</p>
      {pwa.persisted !== null && (
        <div
          className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2"
          data-testid="storage-status"
        >
          <ShieldCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <span className="min-w-0 flex-1 basis-60">
            {t(pwa.persisted ? 'app.storage.persisted' : 'app.storage.best')}
          </span>
          {!pwa.persisted && (
            <Button size="sm" onClick={() => void pwa.requestPersistence()}>
              {t('app.storage.request')}
            </Button>
          )}
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {pwa.updateReady && (
          <Button variant="primary" onClick={pwa.applyUpdate}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t('app.update')}
          </Button>
        )}
        {pwa.canInstall && (
          <Button onClick={() => void pwa.install()}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {t('app.install')}
          </Button>
        )}
        {pwa.installed && <span className="text-sm text-muted">{t('app.installed')}</span>}
        {!pwa.canInstall && !pwa.installed && pwa.supported && (
          <span className="text-sm text-muted">{t('app.installHint')}</span>
        )}
      </div>
    </Panel>
  );
}
