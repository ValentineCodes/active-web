import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { IdentityVerifiedBadge } from '@/components/profile/IdentityVerifiedBadge';
import { AvatarWithViewer } from '@/components/profile/AvatarWithViewer';
import { IconButton } from '@/components/ui/IconButton';

export function ConversationHeader({
  counterpartyName,
  counterpartyAvatarPath,
  counterpartyIdentityVerified = false,
  requestTitle,
  statusLabel,
  onBack,
  actions,
}: {
  counterpartyName: string | null;
  counterpartyAvatarPath: string | null;
  counterpartyIdentityVerified?: boolean;
  requestTitle: string;
  statusLabel?: string | null;
  onBack: () => void;
  actions?: ReactNode;
}) {
  const firstName = counterpartyName?.trim().split(/\s+/)[0] ?? 'Chat';

  return (
    <View className="border-b border-hairline bg-canvas px-2 pb-3 pt-1">
      <View className="min-h-12 flex-row items-center gap-1">
        <View className="shrink-0 self-center">
          <IconButton icon="chevron-back" accessibilityLabel="Go back" onPress={onBack} />
        </View>
        <Pressable
          accessibilityRole="header"
          className="min-w-0 flex-1 flex-row items-center gap-3"
        >
          <View className="shrink-0 self-center">
            <AvatarWithViewer path={counterpartyAvatarPath} name={counterpartyName} size="sm" />
          </View>
          <View className="min-w-0 flex-1 justify-center gap-0.5">
            <View className="max-w-full flex-row items-center gap-1">
              <Text className="shrink text-lg font-bold leading-5 text-ink" numberOfLines={1}>
                {firstName}
              </Text>
              {counterpartyIdentityVerified ? <IdentityVerifiedBadge size={20} /> : null}
            </View>
            <Text className="text-sm leading-5 text-muted" numberOfLines={2}>
              {requestTitle}
            </Text>
            {statusLabel ? (
              <Text className="text-xs leading-4 text-muted" numberOfLines={1}>
                {statusLabel}
              </Text>
            ) : null}
          </View>
        </Pressable>
        {actions ? (
          <View className="shrink-0 flex-row items-center self-center">{actions}</View>
        ) : null}
      </View>
    </View>
  );
}
