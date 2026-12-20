'use client';

import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { ChatUnreadBadge, chatUnreadBadgeLabel } from '@/components/ui/ChatUnreadBadge';
import { useColors } from '@/theme/ThemeProvider';

export function ProjectGroupChatFab({
  onPress,
  unreadCount = 0,
  accessibilityLabel = 'Open project team chat',
}: {
  onPress: () => void;
  unreadCount?: number;
  accessibilityLabel?: string;
}) {
  const colors = useColors();
  const unread = unreadCount > 0 ? unreadCount : 0;
  const label =
    unread > 0
      ? `${accessibilityLabel}, ${unread === 1 ? '1 unread message' : `${unread} unread messages`}`
      : accessibilityLabel;

  return (
    <button
      type="button"
      aria-label={label}
      onClick={onPress}
      className="absolute right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full border border-hairline bg-active shadow-card active:opacity-90"
      style={{
        bottom: 'max(1.25rem, calc(env(safe-area-inset-bottom, 0px) + 1rem))',
      }}
    >
      <IonIcon icon={ionIcons['chatbubble-outline']} size={26} color={colors.onBrand} />
      <ChatUnreadBadge count={unread} />
    </button>
  );
}