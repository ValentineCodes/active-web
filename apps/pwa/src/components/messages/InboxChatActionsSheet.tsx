'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { ConversationMuteConfirmSheet } from '@/components/conversation/ConversationMuteConfirmSheet';
import { GistChatCloseConfirmModal } from '@/components/conversation/GistChatCloseConfirmModal';
import { GistChatLeaveConfirmModal } from '@/components/conversation/GistChatLeaveConfirmModal';
import { GroupChatMessageSheetActionRow } from '@/components/conversation/GroupChatMessageActionsSheet';
import { MessageConversationHideConfirmModal } from '@/components/conversation/MessageConversationHideConfirmModal';
import { RequestChatCloseConfirmModal } from '@/components/conversation/RequestChatCloseConfirmModal';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { ionIcons } from '@/components/ui/ion-icons';
import { useOptionalUserId } from '@/features/auth/use-user-id';
import { gistChatGoToGistsMenuAction } from '@/features/gist/gist-chat-header-menu';
import { gistChatMemberHeaderMenuActions } from '@/features/gist/gist-chat-member-header-menu';
import { gistChatOwnerHeaderMenuActions } from '@/features/gist/gist-chat-owner-header-menu';
import {
  leaveGistChat,
  reopenGistChat,
  setGistChatAccessMode,
} from '@/features/gist/gist-group-chat-api';
import { projectChatHeaderMenuActions } from '@/features/projects/project-chat-header-menu';
import {
  invalidateConversationInboxQueries,
  useResolvedRequestConversation,
} from '@/features/requests/conversation-api';
import type { ConversationInboxItem } from '@/features/requests/conversation-inbox-api';
import {
  conversationMuteMenuAction,
  useMutedConversationIds,
  useSetConversationMuted,
  withMuteAction,
} from '@/features/requests/conversation-mute-api';
import { hideMessageConversationFromInbox } from '@/features/requests/message-conversation-inbox-hide-api';
import { requestChatHeaderMenuActions } from '@/features/requests/request-chat-header-menu';
import {
  closeRequestConversation,
  reopenRequestConversation,
} from '@/features/requests/request-conversation-chat-api';
import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';
import { useRouter } from '@/lib/navigation';
import { queryKeys } from '@/lib/query/keys';

type Confirm = 'mute' | 'close' | 'hide' | 'leave';

/** Long-press options for an inbox row — the same actions as that chat's header menu. */
export function InboxChatActionsSheet({
  row,
  open,
  onClose,
}: {
  row: ConversationInboxItem;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = useOptionalUserId();
  const conversation = useResolvedRequestConversation(row.conversationId).data;
  const muted = useMutedConversationIds().has(row.conversationId);
  const setMuted = useSetConversationMuted();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const closeConfirm = () => {
    if (busy || setMuted.isPending) return;
    setConfirm(null);
    setError(null);
  };

  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.resolvedRequestConversation(row.conversationId),
    });
    invalidateConversationInboxQueries(queryClient);
    if (conversation?.requestId) {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.requestConversation(conversation.requestId),
      });
    }
  };

  const run = async (task: () => Promise<unknown>, success: string, failure: string) => {
    setBusy(true);
    setError(null);
    try {
      await task();
      refresh();
      setConfirm(null);
      toast.success(success);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : failure;
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  const gistId = conversation?.gistId ?? null;
  const requestId = conversation?.requestId ?? '';
  const isOwner = Boolean(userId && conversation && userId === conversation.requesterId);
  const closedMessage = 'Chat closed. Members can read messages but cannot send new ones.';

  const kindActions = (): OverflowMenuAction[] => {
    if (!conversation) return [];
    if (row.kind === 'request') {
      return requestChatHeaderMenuActions({
        viewerIsOwner: isOwner,
        chatAccessMode: conversation.chatAccessMode,
        onGoToRequest: () => router.push(`/request/${requestId}`),
        onRequestCloseChat: () => setConfirm('close'),
        onReopenChat: () =>
          void run(
            () => reopenRequestConversation(row.conversationId),
            'Chat reopened.',
            'Could not reopen chat.',
          ),
        onRequestDelete: () => setConfirm('hide'),
      });
    }
    if (row.kind === 'gist_group') {
      if (!gistId) return [];
      const onGoToGists = () => router.push(`/gist/${gistId}`);
      if (isOwner) {
        return gistChatOwnerHeaderMenuActions({
          onGoToGists,
          chatAccessMode: conversation.chatAccessMode,
          onRequestCloseChat: () => setConfirm('close'),
          onReopenChat: () =>
            void run(() => reopenGistChat(gistId), 'Chat reopened.', 'Could not reopen chat.'),
        });
      }
      return userId
        ? gistChatMemberHeaderMenuActions({ onGoToGists, onRequestDelete: () => setConfirm('leave') })
        : [gistChatGoToGistsMenuAction(onGoToGists)];
    }
    return projectChatHeaderMenuActions({
      onGoToProject: () => router.push(`/project/${requestId}`),
      onRequestDelete: () => setConfirm('hide'),
    });
  };

  const actions = conversation
    ? withMuteAction(
        kindActions(),
        conversationMuteMenuAction({
          muted,
          chatOpen:
            conversation.chatAccessMode !== 'closed' && !row.viewerGistChatBlocked,
          onMute: () => setConfirm('mute'),
          onUnmute: () =>
            setMuted.mutate({ conversationId: row.conversationId, muted: false }),
        }),
      )
    : [];

  const confirmDelete = (task: () => Promise<unknown>) =>
    void run(task, 'Chat removed from your inbox.', 'Could not delete chat.');

  return (
    <>
      <VaulSheet open={open && actions.length > 0} onClose={onClose} contentClassName="px-0 py-2">
        <div className="flex w-full flex-col gap-0.5 py-1" role="menu">
          {actions.map((action) =>
            action.icon ? (
              <GroupChatMessageSheetActionRow
                key={action.label}
                action={{ ...action, icon: { type: 'ion', src: ionIcons[action.icon] } }}
                onSelect={() => {
                  action.onPress();
                  onClose();
                }}
              />
            ) : null,
          )}
        </div>
      </VaulSheet>

      <ConversationMuteConfirmSheet
        open={confirm === 'mute'}
        loading={setMuted.isPending}
        onClose={closeConfirm}
        onConfirm={() =>
          setMuted.mutate(
            { conversationId: row.conversationId, muted: true },
            { onSuccess: () => setConfirm(null) },
          )
        }
      />
      {row.kind === 'gist_group' ? (
        <GistChatCloseConfirmModal
          open={confirm === 'close'}
          loading={busy}
          errorMessage={error}
          onClose={closeConfirm}
          onConfirm={() => {
            if (!gistId) return;
            void run(
              () => setGistChatAccessMode(gistId, 'closed'),
              closedMessage,
              'Could not close chat.',
            );
          }}
        />
      ) : (
        <RequestChatCloseConfirmModal
          open={confirm === 'close'}
          loading={busy}
          onClose={closeConfirm}
          onConfirm={() =>
            void run(
              () => closeRequestConversation(row.conversationId),
              closedMessage,
              'Could not close chat.',
            )
          }
        />
      )}
      <GistChatLeaveConfirmModal
        open={confirm === 'leave'}
        loading={busy}
        errorMessage={error}
        onClose={closeConfirm}
        onConfirm={() => {
          if (gistId) confirmDelete(() => leaveGistChat(gistId));
        }}
      />
      <MessageConversationHideConfirmModal
        open={confirm === 'hide'}
        loading={busy}
        errorMessage={error}
        description={
          row.kind === 'request'
            ? 'This removes the chat from your inbox. You can open it again from the request.'
            : 'This removes the chat from your inbox. You can open it again from the project.'
        }
        onClose={closeConfirm}
        onConfirm={() => confirmDelete(() => hideMessageConversationFromInbox(row.conversationId))}
      />
    </>
  );
}
