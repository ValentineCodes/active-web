'use client';

import { memo, type ReactNode } from 'react';

import { AttachmentMessageBubble } from '@/components/conversation/AttachmentMessageBubble';
import { ConversationQuoteBlock } from '@/components/conversation/ConversationQuoteBlock';
import type { GroupChatReactionChip } from '@/features/gist/group-chat-emoji-reactions';
import { GROUP_CHAT_REACTION_BUBBLE_PROTRUSION_MARGIN_CLASS } from '@/components/conversation/GroupChatMessageReactionChips';
import { GroupChatMessageRow } from '@/components/conversation/GroupChatMessageRow';
import type { GroupChatIncomingClusterIdentity } from '@/components/conversation/group-chat-incoming-cluster';
import type { GroupChatThreadActions } from '@/components/conversation/group-chat-thread-actions';
import {
  ProjectWorkMessageTag,
  projectWorkMessageTag,
} from '@/components/conversation/ProjectWorkMessageTag';
import { MessageBubble } from '@/components/conversation/MessageBubble';
import { GroupAnnouncementRow } from '@/components/conversation/GroupAnnouncementRow';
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
import { GROUP_CHAT_BLOCKED_MEMBER_MESSAGE_PLACEHOLDER } from '@/features/gist/group-chat-blocked-members';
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
  directPrivateChat = false,
  senderDisplayNameByUserId,
  groupChat,
  incomingClusterIdentity,
  onJumpToMessage,
  gistReactionChips,
  onGistReactionOpen,
  blockedSenderMessage = false,
  onRetryOutgoing,
  onCancelOutgoing,
}: {
  message: RequestMessage;
  isOutgoing: boolean;
  viewerUserId?: string | null;
  outgoingUploadStateByAttachmentId?: Record<string, ConversationAttachmentUploadState>;
  isProjectGroupChat?: boolean;
  /** Request / project pre-handshake 1:1 — group row layout without sender name. */
  directPrivateChat?: boolean;
  senderDisplayNameByUserId?: ReadonlyMap<string, string>;
  groupChat?: GroupChatThreadActions | null;
  incomingClusterIdentity?: GroupChatIncomingClusterIdentity;
  onJumpToMessage?: (messageId: string) => void;
  gistReactionChips?: GroupChatReactionChip[];
  onGistReactionOpen?: () => void;
  /** Gist group: replaced body when sender was removed by the owner. */
  blockedSenderMessage?: boolean;
  onRetryOutgoing?: () => void;
  onCancelOutgoing?: () => void;
}) {
  const senderDisplayName =
    message.senderDisplayName ?? senderDisplayNameByUserId?.get(message.senderId) ?? null;
  const senderAvatarPath = message.senderAvatarPath ?? null;
  const bubbleCreatedAt =
    groupChat || (isOutgoing && message.outboundDeliveryState) ? message.createdAt : null;
  const outboundDeliveryState = isOutgoing ? message.outboundDeliveryState : undefined;
  const hasGistReactionChips = (gistReactionChips?.length ?? 0) > 0;
  const isLastInSenderCluster = groupChat
    ? (incomingClusterIdentity?.isLastInSenderCluster ?? true)
    : true;
  const reserveIncomingAvatarGutter =
    Boolean(groupChat) &&
    !directPrivateChat &&
    !isOutgoing &&
    !(incomingClusterIdentity?.showSenderAvatar ?? true) &&
    !isLastInSenderCluster;

  const quoteExcerpt =
    message.quoteSnapshot?.body_excerpt?.trim() ||
    (message.replyToMessageId ? 'Quoted message' : null);

  const quotedSenderId = message.quoteSnapshot?.sender_id;
  const quoteAuthorName =
    quotedSenderId != null
      ? quotedSenderId === viewerUserId
        ? 'You'
        : (senderDisplayNameByUserId?.get(quotedSenderId)?.trim() ?? 'Member')
      : null;

  const workTag = projectWorkMessageTag(message.metadata);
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

  const tagged = (bubble: ReactNode) =>
    workTag ? (
      <div
        className={cn(
          'flex w-fit max-w-full flex-col',
          isOutgoing ? 'items-end self-end' : 'items-start self-start',
        )}
      >
        <ProjectWorkMessageTag {...workTag} />
        {bubble}
      </div>
    ) : (
      bubble
    );

  const wrapDirect = (node: ReactNode) => (
    <ChatMessageColumn
      isOutgoing={isOutgoing}
      isProjectGroupChat={isProjectGroupChat}
      isGroupChat={Boolean(groupChat)}
    >
      {quoteBlock}
      {tagged(node)}
    </ChatMessageColumn>
  );

  const wrapGroup = (
    node: ReactNode,
    { includeQuote = true }: { includeQuote?: boolean } = {},
  ) => {
    if (!groupChat) return wrapDirect(node);

    return (
      <div className="flex w-full flex-col">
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
          reserveIncomingAvatarGutter={reserveIncomingAvatarGutter}
          onOpenSenderProfile={(senderId) => groupChat.onOpenSenderProfile(senderId, message)}
          onOpenMessageActions={() => groupChat.onOpenMenuMessageId(message.id)}
        >
          {includeQuote ? quoteBlock : null}
          <ChatMessageColumn
            isOutgoing={isOutgoing}
            isProjectGroupChat={isProjectGroupChat}
            isGroupChat
          >
            {tagged(node)}
          </ChatMessageColumn>
        </GroupChatMessageRow>
        {hasGistReactionChips ? (
          <div className={GROUP_CHAT_REACTION_BUBBLE_PROTRUSION_MARGIN_CLASS} aria-hidden />
        ) : null}
      </div>
    );
  };

  const wrap = groupChat ? wrapGroup : wrapDirect;

  if (isProjectGroupAnnouncementMessage(message) || isSystemMessage(message)) {
    return <GroupAnnouncementRow body={viewerFacingSystemMessageBody(message, viewerUserId)} />;
  }

  if (blockedSenderMessage && groupChat) {
    return wrapGroup(
      <MessageBubble
        message={{ body: GROUP_CHAT_BLOCKED_MEMBER_MESSAGE_PLACEHOLDER }}
        isOutgoing={isOutgoing}
        createdAt={bubbleCreatedAt}
        isGroupChat
        isLastInSenderCluster={isLastInSenderCluster}
        blockedSenderPlaceholder
        outboundDeliveryState={outboundDeliveryState}
      />,
      { includeQuote: false },
    );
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
          gistReactionChips={gistReactionChips}
          onGistReactionOpen={onGistReactionOpen}
          onRetry={isOutgoing ? onRetryOutgoing : undefined}
          onCancel={isOutgoing ? onCancelOutgoing : undefined}
          outboundDeliveryState={outboundDeliveryState}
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
          gistReactionChips={gistReactionChips}
          onGistReactionOpen={onGistReactionOpen}
          outboundDeliveryState={outboundDeliveryState}
        />,
      );
    }

    return null;
  }

  return <GroupAnnouncementRow body={viewerFacingSystemMessageBody(message, viewerUserId)} />;
});