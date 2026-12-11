'use client';

import { useState } from 'react';

import { FlowScreen } from '@/components/layout/FlowScreen';
import { UnblockUserConfirmModal } from '@/components/settings/UnblockUserConfirmModal';
import { Avatar } from '@/components/ui/Avatar';
import { ListRowsSkeleton } from '@/components/ui/content-skeletons';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import type { BlockedUserRow } from '@/features/social/social-api';
import { useBlockedUsers, useUnblockUser } from '@/features/social/social-api';
import { toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';

export function BlockedUsersPage() {
  const blocked = useBlockedUsers();
  const unblock = useUnblockUser();
  const [pendingUnblock, setPendingUnblock] = useState<BlockedUserRow | null>(null);

  const confirmUnblock = () => {
    if (!pendingUnblock) return;
    const userId = pendingUnblock.user_id;
    const name = pendingUnblock.display_name?.trim() || 'User';
    unblock.mutate(userId, {
      onSuccess: () => {
        setPendingUnblock(null);
        toast.success(`${name} unblocked`);
      },
      onError: (error) => toast.error(toUserMessage(error)),
    });
  };

  return (
    <>
      <FlowScreen title="Blocked users" backTo="/settings" bodyClassName="flex flex-col gap-4 pb-8">
        {blocked.isPending ? <ListRowsSkeleton count={4} /> : null}
        {blocked.isError ? (
          <InlineError error={blocked.error} onRetry={() => void blocked.refetch()} />
        ) : null}
        {blocked.isSuccess && !blocked.data.length ? (
          <EmptyState
            layout="list"
            icon="ban-outline"
            title="No blocked users"
            message="Anyone you block will appear here. You can unblock them anytime."
          />
        ) : null}
        {blocked.isSuccess && blocked.data.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {blocked.data.map((row) => (
              <li
                key={row.user_id}
                className="flex flex-row items-center gap-3 rounded-2xl border border-hairline bg-elevated p-4 shadow-card"
              >
                <Avatar size="md" path={row.avatar_path} name={row.display_name} />
                <p className="min-w-0 flex-1 truncate text-lg font-bold leading-6 text-ink">
                  {row.display_name?.trim() || 'User'}
                </p>
                <button
                  type="button"
                  className="shrink-0 text-base font-semibold text-active active:opacity-80"
                  onClick={() => setPendingUnblock(row)}
                >
                  Unblock
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </FlowScreen>

      <UnblockUserConfirmModal
        open={pendingUnblock !== null}
        displayName={pendingUnblock?.display_name ?? 'User'}
        loading={unblock.isPending}
        onClose={() => {
          if (unblock.isPending) return;
          setPendingUnblock(null);
        }}
        onConfirm={confirmUnblock}
      />
    </>
  );
}