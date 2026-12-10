'use client';

import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { InlineError } from '@/components/ui/StateView';
import { useBlockedUsers, useUnblockUser } from '@/features/social/social-api';
import { toUserMessage } from '@/lib/supabase/errors';
import { showAppToast } from '@/lib/toast';

export function BlockedAccountsSettings() {
  const blocked = useBlockedUsers();
  const unblock = useUnblockUser();

  if (blocked.isPending) {
    return <p className="px-4 py-3 text-sm text-muted">Loading blocked accounts…</p>;
  }

  if (blocked.isError) {
    return (
      <div className="px-2">
        <InlineError error={blocked.error} onRetry={() => void blocked.refetch()} />
      </div>
    );
  }

  if (!blocked.data?.length) {
    return <p className="px-4 py-3 text-sm text-muted">You have not blocked anyone.</p>;
  }

  return (
    <ul className="flex flex-col">
      {blocked.data.map((row, index) => (
        <li
          key={row.user_id}
          className={`flex flex-row items-center gap-3 px-4 py-3 ${index > 0 ? 'border-t border-hairline' : ''}`}
        >
          <Avatar size="sm" path={row.avatar_path} name={row.display_name} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-medium text-ink">
              {row.display_name?.trim() || 'User'}
            </p>
          </div>
          <Button
            label="Unblock"
            variant="ghost"
            size="sm"
            loading={unblock.isPending}
            onClick={() => {
              unblock.mutate(row.user_id, {
                onSuccess: () => showAppToast('User unblocked'),
                onError: (error) => showAppToast(toUserMessage(error), 'danger'),
              });
            }}
          />
        </li>
      ))}
    </ul>
  );
}