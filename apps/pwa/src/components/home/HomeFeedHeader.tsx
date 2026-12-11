'use client';

import { useLayoutEffect, useRef } from 'react';
import Link from '@/components/AppLink';

import {
  homeFeedChromeTransitionClass,
  useHomeFeedChrome,
} from '@/components/home/HomeFeedChromeContext';
import { Avatar } from '@/components/ui/Avatar';
import { HomeFeedFilterIconButton } from '@/components/home/HomeFeedFilterIconButton';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { type MyAttendance } from '@/features/attendance/api';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/cn';

type Props = {
  guest?: boolean;
  loading: boolean;
  displayName: string | null;
  avatarPath: string | null;
  attendance: MyAttendance | undefined;
  walletAvailable: number | null;
  walletCurrency: string | null;
  onFilterPress: () => void;
  filterActive?: boolean;
  className?: string;
};

export function HomeFeedHeader({
  guest = false,
  loading,
  displayName,
  avatarPath,
  attendance,
  walletAvailable,
  walletCurrency,
  onFilterPress,
  filterActive = false,
  className,
}: Props) {
  const { mainHeaderTranslatePx, registerHeaderHeight } = useHomeFeedChrome();
  const headerRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const node = headerRef.current;
    if (!node) return;

    const report = () => {
      const height = Math.round(node.getBoundingClientRect().height);
      registerHeaderHeight(height);
    };

    report();
    const observer = new ResizeObserver(report);
    observer.observe(node);
    return () => observer.disconnect();
  }, [registerHeaderHeight, guest, loading]);

  return (
    <header
      ref={headerRef}
      className={cn(
        'pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-row items-center gap-3 px-5 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]',
        homeFeedChromeTransitionClass,
        className,
      )}
      style={{ transform: `translateY(${mainHeaderTranslatePx}px)` }}
    >
      <div className="pointer-events-auto flex h-10 w-10 shrink-0 items-center justify-center">
        {guest ? (
          <Link
            href="/sign-in"
            aria-label="Sign in"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full active:opacity-90"
          >
            <Avatar size="sm" path={null} name={null} />
          </Link>
        ) : loading ? (
          <SkeletonBlock className="h-10 w-10 rounded-full" />
        ) : (
          <Link
            href="/profile"
            aria-label="Open your profile"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full active:opacity-90"
          >
            <Avatar size="sm" path={avatarPath} name={displayName} />
          </Link>
        )}
      </div>

      <div className="pointer-events-auto flex h-10 min-w-0 flex-1 items-center justify-center">
        {guest || loading ? null : walletAvailable != null && walletCurrency ? (
          <Link
            href="/wallet"
            aria-label={`Wallet balance ${formatMoney(walletAvailable, walletCurrency)}`}
            className="truncate text-base font-bold leading-none text-active active:opacity-90"
          >
            {formatMoney(walletAvailable, walletCurrency)}
          </Link>
        ) : null}
        {!guest && loading ? <SkeletonBlock className="h-7 w-20 rounded-md" /> : null}
      </div>

      <div className="pointer-events-auto flex h-10 w-10 shrink-0 items-center justify-center">
        <HomeFeedFilterIconButton active={filterActive} onPress={onFilterPress} />
      </div>
    </header>
  );
}