import { Text, View } from 'react-native';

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
    return <Text className="px-4 py-3 text-sm text-muted">Loading blocked accounts…</Text>;
  }

  if (blocked.isError) {
    return (
      <View className="px-2">
        <InlineError error={blocked.error} onRetry={() => void blocked.refetch()} />
      </View>
    );
  }

  if (!blocked.data?.length) {
    return <Text className="px-4 py-3 text-sm text-muted">You have not blocked anyone.</Text>;
  }

  return (
    <View>
      {blocked.data.map((row, index) => (
        <View
          key={row.user_id}
          className={`flex-row items-center gap-3 px-4 py-3 ${index > 0 ? 'border-t border-hairline' : ''}`}
        >
          <Avatar size="sm" path={row.avatar_path} name={row.display_name} />
          <Text className="min-w-0 flex-1 text-base font-medium text-ink" numberOfLines={1}>
            {row.display_name?.trim() || 'User'}
          </Text>
          <Button
            label="Unblock"
            variant="ghost"
            size="sm"
            loading={unblock.isPending}
            onPress={() => {
              unblock.mutate(row.user_id, {
                onSuccess: () => showAppToast('User unblocked'),
                onError: (error) => showAppToast(toUserMessage(error)),
              });
            }}
          />
        </View>
      ))}
    </View>
  );
}