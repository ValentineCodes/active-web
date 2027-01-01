'use client';

import {
  groupChatMessageSheetActions,
  type GroupChatMessageMenuActions,
  type GroupChatMessageSheetAction,
} from '@/components/conversation/group-chat-message-menu';
import { IonIcon } from '@/components/ui/IonIcon';
import { OcticonIcon } from '@/components/ui/OcticonIcon';
import { VaulSheet } from '@/components/ui/VaulSheet';
import {
  GROUP_CHAT_QUICK_REACTION_EMOJIS,
  type GroupChatQuickReactionEmoji,
} from '@/features/gist/group-chat-emoji-reactions';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

function GroupChatMessageSheetActionIcon({
  action,
  color,
}: {
  action: GroupChatMessageSheetAction;
  color: string;
}) {
  if (action.icon.type === 'octicon') {
    return <OcticonIcon name={action.icon.name} size={22} color={color} />;
  }
  return <IonIcon icon={action.icon.src} size={22} color={color} />;
}

export function GroupChatMessageSheetActionRow({
  action,
  onSelect,
}: {
  action: GroupChatMessageSheetAction;
  onSelect: () => void;
}) {
  const colors = useColors();
  const iconColor = action.destructive ? colors.danger : colors.ink;

  return (
    <button
      type="button"
      role="menuitem"
      className="flex w-full flex-row items-center gap-3 px-5 py-3.5 text-left active:bg-surface"
      onClick={onSelect}
    >
      <GroupChatMessageSheetActionIcon action={action} color={iconColor} />
      <span
        className={cn(
          'text-base font-medium',
          action.destructive ? 'text-danger' : 'text-ink',
        )}
      >
        {action.label}
      </span>
    </button>
  );
}

function GroupChatQuickReactionRow({
  onReact,
}: {
  onReact: (emoji: GroupChatQuickReactionEmoji) => void;
}) {
  return (
    <div
      className="flex flex-row items-center justify-between gap-1 border-b border-hairline px-4 pb-3 pt-1"
      role="group"
      aria-label="React to message"
    >
      {GROUP_CHAT_QUICK_REACTION_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          className="flex h-11 w-11 items-center justify-center rounded-full text-2xl active:bg-surface"
          aria-label={`React with ${emoji}`}
          onClick={() => onReact(emoji)}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}

export function GroupChatMessageActionsSheet({
  open,
  menuActions,
  onClose,
  showQuickReactions,
  onQuickReact,
}: {
  open: boolean;
  menuActions: GroupChatMessageMenuActions | null;
  onClose: () => void;
  showQuickReactions?: boolean;
  onQuickReact?: (emoji: GroupChatQuickReactionEmoji) => void;
}) {
  const rows = menuActions ? groupChatMessageSheetActions(menuActions) : [];

  return (
    <VaulSheet open={open} onClose={onClose} contentClassName="px-0 py-2">
      {showQuickReactions && onQuickReact ? (
        <GroupChatQuickReactionRow
          onReact={(emoji) => {
            onQuickReact(emoji);
            onClose();
          }}
        />
      ) : null}
      <div className="flex w-full flex-col gap-0.5 py-1" role="menu">
        {rows.map((action) => (
          <GroupChatMessageSheetActionRow
            key={action.label}
            action={action}
            onSelect={() => {
              action.onPress();
              onClose();
            }}
          />
        ))}
      </div>
    </VaulSheet>
  );
}