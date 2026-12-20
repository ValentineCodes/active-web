'use client';

import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons, type IonIconName } from '@/components/ui/ion-icons';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

export type ConversationChatStatusBannerVariant = 'closed' | 'blocked' | 'join';

const iconByVariant: Record<ConversationChatStatusBannerVariant, IonIconName> = {
  closed: 'lock-closed-outline',
  blocked: 'ban-outline',
  join: 'chatbubbles-outline',
};

const labelByVariant: Record<ConversationChatStatusBannerVariant, string> = {
  closed: 'This chat is closed',
  blocked: "You've been blocked",
  join: 'Join the conversation',
};

const CHAT_STATUS_BANNER_ICON_SIZE = 14;

export function ConversationChatStatusBanner({
  variant,
  label,
  className,
  onPress,
}: {
  variant: ConversationChatStatusBannerVariant;
  label?: string;
  className?: string;
  onPress?: () => void;
}) {
  const colors = useColors();
  const text = label ?? labelByVariant[variant];
  const interactive = Boolean(onPress);
  const Tag = interactive ? 'button' : 'div';

  return (
    <Tag
      type={interactive ? 'button' : undefined}
      onClick={onPress}
      role={interactive ? undefined : 'status'}
      className={cn(
        'flex w-fit flex-row items-center gap-2',
        'rounded-full border border-hairline px-4 py-2 shadow-lg',
        interactive && 'cursor-pointer transition-opacity active:opacity-80',
        className,
      )}
      style={{
        backgroundColor: 'rgb(var(--token-elevated) / 0.8)',
      }}
    >
      <IonIcon
        icon={ionIcons[iconByVariant[variant]]}
        size={CHAT_STATUS_BANNER_ICON_SIZE}
        color={colors.muted}
      />
      <span className="text-sm font-medium leading-5 text-ink">{text}</span>
    </Tag>
  );
}