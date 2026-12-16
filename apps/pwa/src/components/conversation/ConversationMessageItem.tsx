'use client';

import { memo, type ReactNode } from 'react';

import { AttachmentMessageBubble } from '@/components/conversation/AttachmentMessageBubble';
import { ConversationQuoteBlock } from '@/components/conversation/ConversationQuoteBlock';
import { GroupChatMessageRow } from '@/components/conversation/GroupChatMessageRow';
import {
  groupChatMessageMenuActions,
  type GroupChatThreadActions,
} from '@/components/conversation/group-chat-thread-actions';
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
  children,
}: {
  isOutgoing: boolean;
  isProjectGroupChat?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex w-max min-w-0 max-w-full flex-col',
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
  onJumpToMessage,
}: {
  message: RequestMessage;
  isOutgoing: boolean;
  viewerUserId?: string | null;
  outgoingUploadStateByAttachmentId?: Record<string, ConversationAttachmentUploadState>;
  isProjectGroupChat?: boolean;
  senderDisplayNameByUserId?: ReadonlyMap<string, string>;
  groupChat?: GroupChatThreadActions | null;
  onJumpToMessage?: (messageId: string) => void;
}) {
  const senderDisplayName =
    message.senderDisplayName ?? senderDisplayNameByUserId?.get(message.senderId) ?? null;
  const senderAvatarPath = message.senderAvatarPath ?? null;

  const quoteExcerpt =
    message.quoteSnapshot?.body_excerpt?.trim() ||
    (message.replyToMessageId ? 'Quoted message' : null);

  const quoteBlock =
    quoteExcerpt != null ? (
      <ConversationQuoteBlock
        excerpt={quoteExcerpt}
        isOutgoing={isOutgoing}
        onPress={
          message.replyToMessageId
            ? () => onJumpToMessage?.(message.replyToMessageId!)
            : undefined
        }
      />
    ) : null;

  const wrapDirect = (node: ReactNode) => (
    <ChatMessageColumn isOutgoing={isOutgoing} isProjectGroupChat={isProjectGroupChat}>
      {quoteBlock}
      {node}
    </ChatMessageColumn>
  );

  const wrapGroup = (node: ReactNode) => {
    if (!groupChat) return wrapDirect(node);

    const menu = groupChatMessageMenuActions(message, viewerUserId, groupChat);

    const menuOpen = groupChat.openMenuMessageId === message.id;
    const onMenuOpenChange = (open: boolean) => {
      groupChat.onOpenMenuMessageId(open ? message.id : null);
    };

    return (
      <GroupChatMessageRow
        messageId={message.id}
        senderId={message.senderId}
        senderDisplayName={senderDisplayName}
        senderAvatarPath={senderAvatarPath}
        isOutgoing={isOutgoing}
        onOpenSenderProfile={groupChat.onOpenSenderProfile}
        menu={menu}
        menuOpen={menuOpen}
        onMenuOpenChange={onMenuOpenChange}
      >
        {quoteBlock}
        <ChatMessageColumn isOutgoing={isOutgoing} isProjectGroupChat={isProjectGroupChat}>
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
        />,
      );
    }

    if (hasBody) {
      return wrap(<MessageBubble message={chatMessage} isOutgoing={isOutgoing} />);
    }

    return null;
  }

  return <SystemMessageRow message={message} viewerUserId={viewerUserId} />;
});