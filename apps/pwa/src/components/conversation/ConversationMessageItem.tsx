'use client';

import { memo, type ReactNode } from 'react';

import { AttachmentMessageBubble } from '@/components/conversation/AttachmentMessageBubble';
import { ConversationQuoteBlock } from '@/components/conversation/ConversationQuoteBlock';
import { GroupChatMessageRow } from '@/components/conversation/GroupChatMessageRow';
import type { GroupChatIncomingClusterIdentity } from '@/components/conversation/group-chat-incoming-cluster';
import type { GroupChatThreadActions } from '@/components/conversation/group-chat-thread-actions';
import { MessageBubble } from '@/components/conversation/MessageBubble';
import { GroupAnnouncementRow } from '@/components/conversation/GroupAnnouncementRow';
import { SystemMessageRow } from '@/components/conversation/SystemMessageRow';
import type { RequestMessage } from '@/features/requests/conversation-message-model';
import type { ConversationAttachmentUploadState } from '@/features/requests/conversation-attachment-upload-state';
import {
  isSystemMessage,
  isTextMessage,
  messageHasAttachments,
} from '@/features/requests/conversation-message-model';
import { isProjectGroupAnnouncementMessage } from '@/features/projects/project-group-announcement';
import {
  isProjectAssignmentSubmissionMessage,
  projectAssignmentSubmissionDisplayNote,
} from '@/features/projects/project-assignment-submission-message';
import { viewerFacingSystemMessageBody } from '@/features/requests/conversation-system-message-display';
import { cn } from '@/lib/cn';

function ChatMessageColumn({
  isOutgoing,
  isProjectGroupChat,
  isGroupChat,
  children,
}: {
  isOutgoing: boolean;
  isProjectGroupChat?: boolean;
  isGroupChat?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 max-w-full flex-col',
        isGroupChat ? 'w-fit' : 'w-max',
        isProjectGroupChat ? 'max-w-full' : 'max-w-[85%]',
        isOutgoing ? 'items-end' : 'items-start',
      )}
    >
      {children}
    </div>
  );
}

export const ConversationMessageItem = memo(function ConversationMessageItem({
  message,
  isOutgoing,
  viewerUserId,
  outgoingUploadStateByAttachmentId,
  isProjectGroupChat,
  senderDisplayNameByUserId,
  groupChat,
  incomingClusterIdentity,
  onJumpToMessage,
  resolveReplyAuthorName,
}: {
  message: RequestMessage;
  isOutgoing: boolean;
  viewerUserId?: string | null;
  outgoingUploadStateByAttachmentId?: Record<string, ConversationAttachmentUploadState>;
  isProjectGroupChat?: boolean;
  senderDisplayNameByUserId?: ReadonlyMap<string, string>;
  groupChat?: GroupChatThreadActions | null;
  incomingClusterIdentity?: GroupChatIncomingClusterIdentity;
  onJumpToMessage?: (messageId: string) => void;
  resolveReplyAuthorName?: (replyToMessageId: string) => string | null;
}) {
  const senderDisplayName =
    message.senderDisplayName ?? senderDisplayNameByUserId?.get(message.senderId) ?? null;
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
        : (senderDisplayNameByUserId?.get(quotedSenderId)?.trim() ?? 'Member')
      : message.replyToMessageId && resolveReplyAuthorName
        ? resolveReplyAuthorName(message.replyToMessageId)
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
    <ChatMessageColumn
      isOutgoing={isOutgoing}
      isProjectGroupChat={isProjectGroupChat}
      isGroupChat={Boolean(groupChat)}
    >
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
          isOutgoing ? true : (incomingClusterIdentity?.showSenderName ?? true)
        }
        showSenderAvatar={
          isOutgoing ? true : (incomingClusterIdentity?.showSenderAvatar ?? true)
        }
        onOpenSenderProfile={(senderId) => groupChat.onOpenSenderProfile(senderId, message)}
        onOpenMessageActions={() => groupChat.onOpenMenuMessageId(message.id)}
      >
        {quoteBlock}
        <ChatMessageColumn
          isOutgoing={isOutgoing}
          isProjectGroupChat={isProjectGroupChat}
          isGroupChat
        >
          {node}
        </ChatMessageColumn>
      </GroupChatMessageRow>
    );
  };

  const wrap = groupChat ? wrapGroup : wrapDirect;

  if (isProjectGroupAnnouncementMessage(message)) {
    return (
      <GroupAnnouncementRow
        body={viewerFacingSystemMessageBody(message, viewerUserId)}
      />
    );
  }

  if (isSystemMessage(message)) {
    return <SystemMessageRow message={message} viewerUserId={viewerUserId} />;
  }

  if (isTextMessage(message)) {
    const chatMessage = isProjectAssignmentSubmissionMessage(message)
      ? { ...message, body: projectAssignmentSubmissionDisplayNote(message.body) }
      : message;

    const hasBody = chatMessage.body.trim().length > 0;
    const hasAttachments = messageHasAttachments(chatMessage);

    if (!hasBody && !hasAttachments) {
      return null;
    }

    if (hasAttachments) {
      return wrap(
        <AttachmentMessageBubble
          message={chatMessage}
          isOutgoing={isOutgoing}
          uploadStateByAttachmentId={outgoingUploadStateByAttachmentId}
          createdAt={bubbleCreatedAt}
          isGroupChat={Boolean(groupChat)}
          isLastInSenderCluster={isLastInSenderCluster}
        />,
      );
    }

    if (hasBody) {
      return wrap(
        <MessageBubble
          message={chatMessage}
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