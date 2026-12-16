import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/lib/cn';

const INCOMING_CLUSTER_AVATAR_PX = 30;

export function GroupChatMessageRow({
  senderId,
  senderDisplayName,
  senderAvatarPath,
  isOutgoing,
  showSenderName = true,
  showSenderAvatar = true,
  onOpenSenderProfile,
  onOpenMessageActions,
  children,
}: {
  senderId: string;
  senderDisplayName: string | null;
  senderAvatarPath: string | null;
  isOutgoing: boolean;
  showSenderName?: boolean;
  showSenderAvatar?: boolean;
  onOpenSenderProfile: (senderId: string) => void;
  onOpenMessageActions: () => void;
  children: ReactNode;
}) {
  const label = senderDisplayName?.trim() || 'Member';

  const bubble = (
    <Pressable onLongPress={onOpenMessageActions} delayLongPress={320}>
      {children}
    </Pressable>
  );

  if (isOutgoing) {
    return <View className="w-full flex-row justify-end">{bubble}</View>;
  }

  return (
    <View className={cn('w-full max-w-full flex-row items-stretch', showSenderAvatar && 'gap-2')}>
      {showSenderAvatar ? (
        <View
          className="shrink-0 flex-col justify-end"
          style={{ width: INCOMING_CLUSTER_AVATAR_PX }}
        >
          <Pressable
            onPress={() => onOpenSenderProfile(senderId)}
            accessibilityLabel={`View ${label}'s profile`}
          >
            <Avatar path={senderAvatarPath} name={senderDisplayName ?? label} size="xxs" />
          </Pressable>
        </View>
      ) : null}
      <View
        className={cn('shrink flex-col items-start gap-0.5', showSenderAvatar ? 'max-w-[calc(100%-38px)]' : 'max-w-full')}
      >
        {showSenderName ? (
          <Pressable onPress={() => onOpenSenderProfile(senderId)}>
            <Text className="px-1 text-xs font-semibold text-ink">{label}</Text>
          </Pressable>
        ) : null}
        {bubble}
      </View>
    </View>
  );
}