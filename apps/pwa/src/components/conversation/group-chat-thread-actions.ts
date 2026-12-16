import type { RequestMessage } from '@/features/requests/conversation-message-model';

export type GroupChatThreadActions = {
  gistOwnerUserId?: string;
  openMenuMessageId: string | null;
  onOpenMenuMessageId: (messageId: string | null) => void;
  onOpenSenderProfile: (senderId: string) => void;
  onReply: (message: RequestMessage) => void;
  onCopy: (message: RequestMessage) => void;
  onPin?: (messageId: string) => void;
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

  return {
    canPin: isOwner && Boolean(actions.onPin),
    canDelete: isOwn && Boolean(actions.onDelete),
    onReply: () => actions.onReply(message),
    onPin: () => actions.onPin?.(message.id),
    onDelete: () => actions.onDelete?.(message.id),
    onCopy: () => actions.onCopy(message),
  };
}