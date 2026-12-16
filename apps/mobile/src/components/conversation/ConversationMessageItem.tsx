import { memo, type ReactNode } from 'react';
import { View } from 'react-native';

import { AttachmentMessageBubble } from '@/components/conversation/AttachmentMessageBubble';
import { ConversationQuoteBlock } from '@/components/conversation/ConversationQuoteBlock';
import { GroupChatMessageRow } from '@/components/conversation/GroupChatMessageRow';
import type { GroupChatIncomingClusterIdentity } from '@/components/conversation/group-chat-incoming-cluster';
import type { GroupChatThreadActions } from '@/components/conversation/group-chat-thread-actions';
import { MessageBubble } from '@/components/conversation/MessageBubble';
import { SystemMessageRow } from '@/components/conversation/SystemMessageRow';
import type { RequestMessage } from '@/features/requests/conversation-message-model';
import type { ConversationAttachmentUploadState } from '@/features/requests/conversation-attachment-upload-state';
import {
  isSystemMessage,
  isTextMessage,
  messageHasAttachments,
} from '@/features/requests/conversation-message-model';
import { cn } from '@/lib/cn';

function ChatMessageColumn({
  isOutgoing,
  isGroupChat,
  children,
}: {
  isOutgoing: boolean;
  isGroupChat?: boolean;
  children: ReactNode;
}) {
  return (
    <View
      className={cn(
        'min-w-0 max-w-full flex-col',
        isGroupChat ? 'w-fit' : 'w-max max-w-[85%]',
        isOutgoing ? 'items-end' : 'items-start',
      )}
    >
      {children}
    </View>
  );
}

export const ConversationMessageItem = memo(function ConversationMessageItem({
  message,
  isOutgoing,
  viewerUserId,
  outgoingUploadStateByAttachmentId,
  directPrivateChat = false,
  groupChat,
  incomingClusterIdentity,
  counterpartyDisplayName,
  onJumpToMessage,
  onRetryOutgoing,
  onDeleteOutgoing,
}: {
  message: RequestMessage;
  isOutgoing: boolean;
  viewerUserId?: string | null;
  outgoingUploadStateByAttachmentId?: Record<string, ConversationAttachmentUploadState>;
  directPrivateChat?: boolean;
  groupChat?: GroupChatThreadActions | null;
  incomingClusterIdentity?: GroupChatIncomingClusterIdentity;
  counterpartyDisplayName?: string | null;
  onJumpToMessage?: (messageId: string) => void;
  onRetryOutgoing?: () => void;
  onDeleteOutgoing?: () => void;
}) {
  const senderDisplayName = message.senderDisplayName ?? null;
  const senderAvatarPath = message.senderAvatarPath ?? null;
  const bubbleCreatedAt = groupChat ? message.createdAt : null;
  const isLastInSenderCluster = groupChat
    ? (incomingClusterIdentity?.isLastInSenderCluster ?? true)
    : true;

  const quoteExcerpt =
    message.quoteSnapshot?.body_excerpt?.trim() ||
    (message.replyToMessageId ? 'Quoted message' : null);

  const quotedSenderId = message.quoteSnapshot?.sender_id;
  const quoteAuthorName =
    quotedSenderId != null
      ? quotedSenderId === viewerUserId
        ? 'You'
        : (counterpartyDisplayName?.trim() ?? 'Member')
      : null;

  const quoteBlock =
    quoteExcerpt != null ? (
      <ConversationQuoteBlock
        authorName={quoteAuthorName}
        excerpt={quoteExcerpt}
        onPress={
          message.replyToMessageId
            ? () => onJumpToMessage?.(message.replyToMessageId!)
            : undefined
        }
      />
    ) : null;

  const wrapDirect = (node: ReactNode) => (
    <ChatMessageColumn isOutgoing={isOutgoing} isGroupChat={Boolean(groupChat)}>
      {quoteBlock}
      {node}
    </ChatMessageColumn>
  );

  const wrapGroup = (node: ReactNode) => {
    if (!groupChat) return wrapDirect(node);

    return (
      <GroupChatMessageRow
        senderId={message.senderId}
        senderDisplayName={senderDisplayName}
        senderAvatarPath={senderAvatarPath}
        isOutgoing={isOutgoing}
        showSenderName={
          directPrivateChat
            ? false
            : isOutgoing
              ? true
              : (incomingClusterIdentity?.showSenderName ?? true)
        }
        showSenderAvatar={
          directPrivateChat
            ? false
            : isOutgoing
              ? true
              : (incomingClusterIdentity?.showSenderAvatar ?? true)
        }
        onOpenSenderProfile={(senderId) => groupChat.onOpenSenderProfile(senderId, message)}
        onOpenMessageActions={() => groupChat.onOpenMenuMessageId(message.id)}
      >
        {quoteBlock}
        <ChatMessageColumn isOutgoing={isOutgoing} isGroupChat>
          {node}
        </ChatMessageColumn>
      </GroupChatMessageRow>
    );
  };

  const wrap = groupChat ? wrapGroup : wrapDirect;

  if (isSystemMessage(message)) {
    return <SystemMessageRow message={message} viewerUserId={viewerUserId} />;
  }

  if (isTextMessage(message)) {
    const hasBody = message.body.trim().length > 0;
    const hasAttachments = messageHasAttachments(message);

    if (!hasBody && !hasAttachments) {
      return null;
    }

    if (hasAttachments) {
      return wrap(
        <AttachmentMessageBubble
          message={message}
          isOutgoing={isOutgoing}
          uploadStateByAttachmentId={outgoingUploadStateByAttachmentId}
          createdAt={bubbleCreatedAt}
          isGroupChat={Boolean(groupChat)}
          isLastInSenderCluster={isLastInSenderCluster}
          onRetry={onRetryOutgoing}
          onDelete={onDeleteOutgoing}
        />,
      );
    }

    if (hasBody) {
      return wrap(
        <MessageBubble
          message={message}
          isOutgoing={isOutgoing}
          createdAt={bubbleCreatedAt}
          isGroupChat={Boolean(groupChat)}
          isLastInSenderCluster={isLastInSenderCluster}
        />,
      );
    }

    return null;
  }

  return <SystemMessageRow message={message} viewerUserId={viewerUserId} />;
});