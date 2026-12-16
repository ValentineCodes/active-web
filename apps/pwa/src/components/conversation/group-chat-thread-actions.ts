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
  onLocalDelete?: (messageId: string) => void;
  onReportMessage?: (message: RequestMessage) => void;
  onBlockMember?: (message: RequestMessage) => void;
  isGistGroupChat?: boolean;
  isDirectPrivateChat?: boolean;
  blockedGistMemberIds?: ReadonlySet<string>;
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

  const gistGroup = Boolean(actions.isGistGroupChat);
  const directPrivateChat = Boolean(actions.isDirectPrivateChat);
  const senderIsBlocked =
    gistGroup &&
    message.senderId != null &&
    (actions.blockedGistMemberIds?.has(message.senderId) ?? false);

  const canBlockMember =
    gistGroup &&
    isOwner &&
    !isOwn &&
    message.senderId != null &&
    Boolean(actions.onBlockMember);

  return {
    canPin: isOwner && Boolean(actions.onPin) && Boolean(actions.onUnpin),
    isPinned,
    canLocalDelete: gistGroup && Boolean(actions.onLocalDelete),
    canReport:
      (gistGroup || directPrivateChat) && Boolean(actions.onReportMessage) && !isOwn,
    canBlockMember,
    blockMemberIsUnblock: canBlockMember && senderIsBlocked,
    onReply: () => actions.onReply(message),
    onPin: () => actions.onPin?.(message.id),
    onUnpin: () => actions.onUnpin?.(),
    onLocalDelete: () => actions.onLocalDelete?.(message.id),
    onReport: () => actions.onReportMessage?.(message),
    onBlockMember: () => actions.onBlockMember?.(message),
    onCopy: () => actions.onCopy(message),
  };
}