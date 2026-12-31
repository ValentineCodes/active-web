'use client';

import { useLayoutEffect, useRef } from 'react';
import Link from '@/components/AppLink';

import { Avatar } from '@/components/ui/Avatar';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { SkeletonCircle, SkeletonLine } from '@/components/ui/Skeleton';
import { useContextualAuth } from '@/features/auth/ContextualAuthProvider';
import { useNotificationUnreadCount } from '@/features/notifications/inbox';
import { formatMoney } from '@/lib/format';
import { useColors } from '@/theme/ThemeProvider';

type Props = {
  guest?: boolean;
  loading: boolean;
  displayName: string | null;
  avatarPath: string | null;
  walletAvailable: number | null;
  walletCurrency: string | null;
  onHeightChange: (heightPx: number) => void;
};

const BELL_CLASS =
  'relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-hairline bg-surface active:opacity-90';

export function HomeFeedHeader({
  guest = false,
  loading,
  displayName,
  avatarPath,
  walletAvailable,
  walletCurrency,
  onHeightChange,
}: Props) {
  const colors = useColors();
  const contextualAuth = useContextualAuth();
  const unread = useNotificationUnreadCount();
  const unreadCount = guest ? 0 : (unread.data ?? 0);
  const headerRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const node = headerRef.current;
    if (!node) return;

    const report = () => onHeightChange(Math.round(node.getBoundingClientRect().height));
    report();
    const observer = new ResizeObserver(report);
    observer.observe(node);
    return () => observer.disconnect();
  }, [onHeightChange]);

  const bell = <IonIcon icon={ionIcons['notifications-outline']} size={22} color={colors.ink} />;

  return (
    <header
      ref={headerRef}
      className="absolute inset-x-0 top-0 z-20 flex flex-row items-center justify-between gap-3 bg-canvas px-5 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-md"
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center">
        {guest ? (
          <Link href="/sign-in" aria-label="Sign in" className="rounded-full active:opacity-90">
            <Avatar size="sm" path={null} name={null} />
          </Link>
        ) : loading ? (
          <SkeletonCircle className="h-10 w-10" />
        ) : (
          <Link href="/profile" aria-label="Open your profile" className="rounded-full active:opacity-90">
            <Avatar size="sm" path={avatarPath} name={displayName} />
          </Link>
        )}
      </div>

      <div className="flex min-w-0 flex-row items-center gap-3">
        {guest ? null : loading ? (
          <SkeletonLine className="h-11 w-28 rounded-full" />
        ) : walletAvailable != null && walletCurrency ? (
          <Link
            href="/wallet"
            aria-label={`Wallet balance ${formatMoney(walletAvailable, walletCurrency)}`}
            className="inline-flex h-11 min-w-0 items-center rounded-full border border-active/25 bg-active/10 px-5 text-base font-bold text-active active:opacity-90"
          >
            <span className="truncate">{formatMoney(walletAvailable, walletCurrency)}</span>
          </Link>
        ) : null}

        {guest ? (
          <button
            type="button"
            aria-label="Notifications"
            onClick={() => contextualAuth.requestAuth({ type: 'notifications' })}
            className={BELL_CLASS}
          >
            {bell}
          </button>
        ) : (
          <Link
            href="/notifications"
            aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
            className={BELL_CLASS}
          >
            {bell}
            {unreadCount > 0 ? (
              <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-danger px-1 text-center text-xs font-bold leading-5 text-white">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            ) : null}
          </Link>
        )}
      </div>
    </header>
  );
}
