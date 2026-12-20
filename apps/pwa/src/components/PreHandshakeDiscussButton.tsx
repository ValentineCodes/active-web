'use client';

import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { cn } from '@/lib/cn';
import { ChatUnreadBadge } from '@/components/ui/ChatUnreadBadge';
import { useColors } from '@/theme/ThemeProvider';

export function PreHandshakeDiscussButton({
  onPress,
  loading = false,
  compact = false,
  unreadCount = 0,
}: {
  onPress: () => void;
  loading?: boolean;
  compact?: boolean;
  unreadCount?: number;
}) {
  const colors = useColors();
  const size = compact ? 40 : 56;
  const iconSize = compact ? 20 : 24;
  const unread = unreadCount > 0 ? unreadCount : 0;
  const label =
    unread > 0
      ? `Discuss, ${unread === 1 ? '1 unread message' : `${unread} unread messages`}`
      : 'Discuss';

  return (
    <span className="relative inline-flex shrink-0">
      <button
        type="button"
        aria-label={label}
        aria-busy={loading}
        disabled={loading}
        onClick={(event) => {
          event.stopPropagation();
          onPress();
        }}
        style={{ height: size, width: size, borderRadius: size / 2 }}
        className={cn(
          'flex shrink-0 items-center justify-center border border-hairline bg-active-soft',
          loading && 'opacity-60',
        )}
      >
        {loading ? (
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-active border-t-transparent" />
        ) : (
          <IonIcon icon={ionIcons['chatbubble-outline']} size={iconSize} color={colors.active} />
        )}
      </button>
      <ChatUnreadBadge count={unread} className={compact ? 'border-elevated' : undefined} />
    </span>
  );
}
