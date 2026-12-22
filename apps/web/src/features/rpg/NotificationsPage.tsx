import type { Language, NotificationKind } from '@system/core';
import {
  CheckCheck,
  Flag,
  Info,
  ShoppingBag,
  Skull,
  Trash2,
  TrendingUp,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useActions } from '@/data/actions';
import { formatDateTime } from '@/data/format';
import { useNotifications, useSettings } from '@/data/queries';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { EmptyState, PageHeader } from '@/ui/Panel';

const ICONS: Record<NotificationKind, LucideIcon> = {
  achievement: Trophy,
  level: TrendingUp,
  boss: Skull,
  challenge: Flag,
  shop: ShoppingBag,
  system: Info,
};

export function NotificationsPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const settings = useSettings();
  const actions = useActions();
  const notifications = useNotifications();
  const unread = notifications.filter((item) => item.readAt === null).length;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('nav.notifications')}
        lead={t('notifications.lead')}
        actions={
          notifications.length > 0 ? (
            <>
              <Button
                disabled={unread === 0}
                onClick={() => void actions.markNotificationsRead(null)}
              >
                <CheckCheck className="h-4 w-4" aria-hidden="true" />
                {t('notifications.readAll')}
              </Button>
              <Button
                variant="ghost"
                disabled={unread === notifications.length}
                onClick={() => void actions.deleteNotifications(null)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {t('notifications.clearRead')}
              </Button>
            </>
          ) : undefined
        }
      />
      {notifications.length === 0 ? (
        <EmptyState title={t('notifications.empty.title')} hint={t('notifications.empty.hint')} />
      ) : (
        <ul className="flex flex-col gap-2" data-testid="notification-list">
          {notifications.map((item) => {
            const Icon = ICONS[item.kind];
            return (
              <li
                key={item.id}
                className={cn(
                  'sys-window flex items-start gap-3 p-3',
                  item.readAt === null && 'border-accent/60',
                )}
                data-testid="notification"
                data-unread={item.readAt === null}
              >
                <Icon
                  className={cn(
                    'mt-0.5 h-5 w-5 shrink-0',
                    item.readAt === null ? 'text-accent' : 'text-muted',
                  )}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="break-words">
                    <span className="text-muted">{t(`notifications.kind.${item.kind}`)}: </span>
                    {item.link ? (
                      <Link
                        to={item.link}
                        className="font-medium underline-offset-4 hover:underline"
                        onClick={() =>
                          item.readAt === null && void actions.markNotificationsRead(item.id)
                        }
                      >
                        {item.title}
                      </Link>
                    ) : (
                      <span className="font-medium">{item.title}</span>
                    )}
                  </p>
                  {item.body && <p className="break-words text-sm text-muted">{item.body}</p>}
                  <p className="text-xs text-muted">
                    {formatDateTime(item.createdAt, language, settings.timeZone)}
                  </p>
                </div>
                {item.readAt === null && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void actions.markNotificationsRead(item.id)}
                  >
                    {t('notifications.read')}
                  </Button>
                )}
                <button
                  type="button"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
                  aria-label={t('notifications.delete', { title: item.title })}
                  onClick={() => void actions.deleteNotifications(item.id)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
