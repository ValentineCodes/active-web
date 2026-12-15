'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';

import { SignOutConfirmModal } from '@/components/profile/SignOutConfirmModal';
import { OverflowMenuItems } from '@/components/social/OverflowMenuItems';
import { IconButton } from '@/components/ui/IconButton';
import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';
import { signOut } from '@/features/auth/api';
import { useRouter } from '@/lib/navigation';

export function ProfilePageHeaderActions() {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const leave = useMutation({
    mutationFn: signOut,
    onSuccess: () => {
      window.location.href = '/home';
    },
  });

  const menuActions = useMemo<OverflowMenuAction[]>(
    () => [
      {
        label: 'Reviews',
        icon: 'star-outline',
        onPress: () => router.push('/profile/reviews'),
      },
      {
        label: 'Saved places',
        icon: 'location-outline',
        onPress: () => router.push('/profile/locations'),
      },
      {
        label: 'Bank accounts',
        icon: 'receipt-outline',
        onPress: () => router.push('/profile/bank-accounts'),
      },
      {
        label: 'Wallet',
        icon: 'wallet-outline',
        onPress: () => router.push('/wallet'),
      },
      {
        label: 'Analytics',
        icon: 'pulse-outline',
        onPress: () => router.push('/analytics'),
      },
      {
        label: 'Settings',
        icon: 'settings-outline',
        onPress: () => router.push('/settings'),
      },
      {
        label: 'Sign out',
        icon: 'log-out-outline',
        destructive: true,
        onPress: () => setSignOutConfirmOpen(true),
      },
    ],
    [router],
  );

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [menuOpen]);

  return (
    <>
      <div className="flex shrink-0 flex-row items-center gap-4">
        <IconButton
          icon="create-outline"
          variant="surface"
          accessibilityLabel="Edit profile"
          onClick={() => router.push('/profile/edit')}
        />
        <div ref={menuRef} className="relative">
          <IconButton
            icon="ellipsis-horizontal"
            variant="surface"
            accessibilityLabel="More options"
            onClick={() => setMenuOpen((open) => !open)}
          />
          {menuOpen ? (
            <div className="absolute right-0 top-full z-50 mt-1">
              <OverflowMenuItems
                comfortable
                actions={menuActions}
                onAction={(action) => {
                  setMenuOpen(false);
                  action.onPress();
                }}
              />
            </div>
          ) : null}
        </div>
      </div>

      <SignOutConfirmModal
        open={signOutConfirmOpen}
        loading={leave.isPending}
        errorMessage={
          leave.isError
            ? leave.error instanceof Error
              ? leave.error.message
              : 'Could not sign out.'
            : null
        }
        onClose={() => {
          if (!leave.isPending) setSignOutConfirmOpen(false);
        }}
        onConfirm={() => leave.mutate()}
      />
    </>
  );
}