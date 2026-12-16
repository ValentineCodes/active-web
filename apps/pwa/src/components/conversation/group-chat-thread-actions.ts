import type { RequestMessage } from '@/features/requests/conversation-message-model';

export type GroupChatThreadActions = {
  gistOwnerUserId?: string;
  pinnedMessageId?: string | null;
  openMenuMessageId: string | null;
  onOpenMenuMessageId: (messageId: string | null) => void;
  onOpenSenderProfile: (senderId: string, message?: RequestMessage) => void;
  onReply: (message: RequestMessage) => void;
  onCopy: (message: RequestMessage) => void;
  onPin?: (messageId: string) => void;
  onUnpin?: () => void;
  onDelete?: (messageId: string) => void;
};

export function groupChatMessageMenuActions(
  message: RequestMessage,
  viewerUserId: string | null | undefined,
  actions: GroupChatThreadActions,
) {
  const isOwn = viewerUserId != null && message.senderId === viewerUserId;
  const isOwner =
    actions.gistOwnerUserId != null &&
    viewerUserId != null &&
    actions.gistOwnerUserId === viewerUserId;

  const isPinned =
    actions.pinnedMessageId != null && message.id === actions.pinnedMessageId;

  return {
    canPin: isOwner && Boolean(actions.onPin) && Boolean(actions.onUnpin),
    isPinned,
    canDelete: isOwn && Boolean(actions.onDelete),
    onReply: () => actions.onReply(message),
    onPin: () => actions.onPin?.(message.id),
    onUnpin: () => actions.onUnpin?.(),
    onDelete: () => actions.onDelete?.(message.id),
    onCopy: () => actions.onCopy(message),
  };
}