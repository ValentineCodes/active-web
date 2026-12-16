'use client';

import { leaveMessageThread, parseConversationReturnTo } from '@/lib/conversation-navigation';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { LiveProfilePhotoCapture } from '@/components/profile/LiveProfilePhotoCapture';
import { ProfilePhotoCaptureContent } from '@/components/profile/ProfilePhotoCaptureContent';
import {
  ConversationComposer,
  type ComposerPendingAttachment,
  type ComposerReplyTarget,
} from '@/components/conversation/ConversationComposer';
import { ConversationPinnedBar } from '@/components/conversation/ConversationPinnedBar';
import {
  PersonProfileSheet,
  type PersonProfilePreview,
} from '@/components/profile/PersonProfileSheet';
import { ConversationDateSeparator } from '@/components/conversation/ConversationDateSeparator';
import { ConversationHeader } from '@/components/conversation/ConversationHeader';
import { ConversationMessageItem } from '@/components/conversation/ConversationMessageItem';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import {
  ConversationMessagesSkeleton,
  ConversationScreenSkeleton,
} from '@/components/ui/content-skeletons';
import { InlineError } from '@/components/ui/StateView';
import { cn } from '@/lib/cn';
import { useRouteParam } from '@/lib/route-param';
import { useUserId } from '@/features/auth/use-user-id';
import { uploadLiveProfilePhoto } from '@/features/profile/capture-live-profile-photo';
import { useChatSendGate } from '@/features/profile/use-chat-send-gate';
import { shouldShowChatDaySeparatorChronological } from '@/features/requests/chat-day-separators';
import { isProjectGroupAnnouncementMessage } from '@/features/projects/project-group-announcement';
import {
  createPendingMessageId,
  upsertMessageInCache,
  useLiveConversationMessages,
  useResolvedRequestConversation,
  useRequestMessages,
  useSendRequestMessage,
  useSendRequestMessageAttachment,
} from '@/features/requests/conversation-api';
import {
  deleteGistGroupMessage,
  fetchConversationMessagesAround,
  gistQuoteExcerpt,
  setGistChatPinnedMessage,
} from '@/features/gist/gist-group-chat-api';
import { profileQueryOptions } from '@/features/profile/api';
import {
  personProfilePreviewFromMessageSender,
  personProfilePreviewFromProfileRow,
} from '@/features/profile/person-profile-preview';
import { copyTextToClipboard } from '@/lib/copy-to-clipboard';
import type { RequestMessage } from '@/features/requests/conversation-message-model';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query/keys';
import { isSystemMessage } from '@/features/requests/conversation-message-model';
import {
  initialUploadStates,
  isConversationUploadCancelledError,
  type ConversationAttachmentUploadState,
} from '@/features/requests/conversation-attachment-upload-state';
import {
  assertConversationMessageSendable,
  createConversationClientSendId,
} from '@/features/requests/conversation-message-send';
import { formatSharedLocationMessageBody } from '@/features/requests/conversation-shared-location';
import { formatAgo } from '@/lib/format';
import { positionErrorMessage, requestPosition } from '@/lib/geolocation';
import { toast } from 'sonner';
import { useProjectGroupConversationMembers } from '@/features/projects/project-group-chat-api';
import {
  formatGroupMemberNames,
  groupMemberLineLabels,
} from '@/features/projects/project-group-chat-display';
import { useMarkConversationReadWhenVisible } from '@/features/requests/conversation-inbox-api';

export function ConversationPage() {
  const router = useRouter();
  const search = useSearchParams();
  const id = useRouteParam('id');
  const returnTo = parseConversationReturnTo(search.get('returnTo'));
  const queryClient = useQueryClient();
  const goBack = () => leaveMessageThread(router, returnTo);
  const userId = useUserId();
  const conversation = useResolvedRequestConversation(id);
  const conversationId = conversation.data?.conversationId;
  const requestId = conversation.data?.requestId ?? '';
  const messages = useRequestMessages(conversationId);
  const sendText = useSendRequestMessage(conversationId ?? '', requestId);
  const sendAttachment = useSendRequestMessageAttachment(conversationId ?? '', requestId);
  const {
    profile,
    gateChatSend,
    photoReady,
    captureButtonLabel,
    capturePhoto,
    resumePendingSend,
    isChatSendBlockedByProfilePhoto,
  } = useChatSendGate();
  const [focused, setFocused] = useState(true);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [sharingLocation, setSharingLocation] = useState(false);
  const [replyTarget, setReplyTarget] = useState<ComposerReplyTarget | null>(null);
  const [scrollTargetMessageId, setScrollTargetMessageId] = useState<string | null>(null);
  const [profilePreview, setProfilePreview] = useState<PersonProfilePreview | null>(null);
  const [openGroupMenuMessageId, setOpenGroupMenuMessageId] = useState<string | null>(null);

  const isGistGroupChat = conversation.data?.conversationKind === 'gist_group';
  const isProjectGroupChat = conversation.data?.conversationKind === 'project_group';
  const isGroupThread = isGistGroupChat || isProjectGroupChat;
  const gistId = conversation.data?.gistId;
  const gistOwnerUserId = conversation.data?.requesterId ?? '';
  const groupMembers = useProjectGroupConversationMembers(conversationId, isProjectGroupChat);
  const groupMemberSubtitle = isProjectGroupChat
    ? formatGroupMemberNames(groupMemberLineLabels(groupMembers.data ?? [], userId ?? undefined))
    : null;
  const senderDisplayNameByUserId = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of groupMembers.data ?? []) {
      const name = row.display_name?.trim();
      if (name) map.set(row.user_id, name);
    }
    return map;
  }, [groupMembers.data]);

  const sendLockRef = useRef(false);
  const cancelUploadRef = useRef(false);
  const clientSendIdRef = useRef<string | null>(null);
  const [outgoingUploadByMessageId, setOutgoingUploadByMessageId] = useState<
    Record<string, Record<string, ConversationAttachmentUploadState>>
  >({});

  const openCapture = () => setCaptureOpen(true);

  const clearOutgoingUploadState = useCallback((messageId: string) => {
    setOutgoingUploadByMessageId((current) => {
      if (!current[messageId]) return current;
      const next = { ...current };
      delete next[messageId];
      return next;
    });
  }, []);

  const setOutgoingAttachmentState = useCallback(
    (messageId: string, attachmentId: string, state: ConversationAttachmentUploadState) => {
      setOutgoingUploadByMessageId((current) => ({
        ...current,
        [messageId]: {
          ...current[messageId],
          [attachmentId]: state,
        },
      }));
    },
    [],
  );

  const threadVisible =
    focused && Boolean(conversationId) && conversation.isSuccess && !conversation.isPending;

  useMarkConversationReadWhenVisible(conversationId, userId ?? undefined, threadVisible);

  useLiveConversationMessages(
    conversationId,
    requestId,
    focused && Boolean(conversationId),
    conversation.data?.counterpartyDisplayName,
  );

  useEffect(() => {
    const onVis = () => setFocused(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollToLatest = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const rows = messages.messagesChronological ?? [];
  const gistSenderSubtitle = useMemo(() => {
    if (!isGistGroupChat) return null;

    const senderIds: string[] = [];
    for (const message of rows) {
      if (isProjectGroupAnnouncementMessage(message) || isSystemMessage(message)) continue;
      if (!senderIds.includes(message.senderId)) senderIds.push(message.senderId);
    }

    const ordered: string[] = [];
    const viewerIsGistOwner = userId === gistOwnerUserId;
    if (viewerIsGistOwner) {
      for (const senderId of senderIds) {
        if (senderId !== gistOwnerUserId) ordered.push(senderId);
      }
      if (senderIds.includes(gistOwnerUserId)) ordered.push(gistOwnerUserId);
    } else {
      if (senderIds.includes(gistOwnerUserId)) ordered.push(gistOwnerUserId);
      for (const senderId of senderIds) {
        if (senderId !== gistOwnerUserId) ordered.push(senderId);
      }
    }

    const labels = ordered.map((senderId) => {
      if (userId === senderId) return 'You';
      const fromMessage = rows.find((row) => row.senderId === senderId)?.senderDisplayName?.trim();
      return fromMessage || senderDisplayNameByUserId.get(senderId) || 'Member';
    });

    const line = formatGroupMemberNames(labels);
    return line || null;
  }, [gistOwnerUserId, isGistGroupChat, rows, senderDisplayNameByUserId, userId]);

  const pinnedMessage = useMemo(() => {
    const pinnedId = conversation.data?.pinnedMessageId;
    if (!pinnedId) return null;
    return rows.find((row) => row.id === pinnedId) ?? null;
  }, [conversation.data?.pinnedMessageId, rows]);

  const scrollToMessage = useCallback((messageId: string) => {
    const el = document.getElementById(`conversation-message-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return true;
    }
    return false;
  }, []);

  const jumpToMessage = useCallback(
    async (messageId: string) => {
      if (!conversationId) return;
      if (scrollToMessage(messageId)) return;

      try {
        const around = await fetchConversationMessagesAround(conversationId, messageId);
        for (const row of around) {
          upsertMessageInCache(queryClient, conversationId, row);
        }
        setScrollTargetMessageId(messageId);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not load message.');
      }
    },
    [conversationId, queryClient, scrollToMessage],
  );

  useEffect(() => {
    if (!scrollTargetMessageId) return;
    if (scrollToMessage(scrollTargetMessageId)) {
      setScrollTargetMessageId(null);
    }
  }, [rows, scrollTargetMessageId, scrollToMessage]);

  const startReply = useCallback((message: RequestMessage) => {
    setReplyTarget({
      messageId: message.id,
      label: gistQuoteExcerpt(message).slice(0, 120),
    });
  }, []);

  const copyMessage = useCallback(async (message: RequestMessage) => {
    const text = message.body.trim() || gistQuoteExcerpt(message);
    if (!text) {
      toast.error('Nothing to copy.');
      return;
    }
    const copied = await copyTextToClipboard(text);
    if (copied) toast.success('Copied.');
    else toast.error('Could not copy.');
  }, []);

  const openSenderProfile = useCallback(
    async (senderId: string, hint?: RequestMessage) => {
      try {
        const row = await queryClient.fetchQuery(profileQueryOptions(senderId));
        setProfilePreview(personProfilePreviewFromProfileRow(row));
      } catch {
        setProfilePreview(
          personProfilePreviewFromMessageSender({
            senderId,
            senderDisplayName:
              hint?.senderDisplayName ?? senderDisplayNameByUserId.get(senderId),
            senderAvatarPath: hint?.senderAvatarPath,
          }),
        );
      }
    },
    [queryClient, senderDisplayNameByUserId],
  );

  const deleteGistMessage = useCallback(
    async (messageId: string) => {
      try {
        await deleteGistGroupMessage(messageId);
        if (conversationId) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.requestMessages(conversationId),
          });
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not delete message.');
      }
    },
    [conversationId, queryClient],
  );

  const pinGistMessage = useCallback(
    async (messageId: string) => {
      if (!gistId) return;
      try {
        await setGistChatPinnedMessage(gistId, messageId);
        void queryClient.invalidateQueries({
          queryKey: queryKeys.resolvedRequestConversation(conversationId ?? ''),
        });
        toast.success('Message pinned.');
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not pin message.');
      }
    },
    [conversationId, gistId, queryClient],
  );

  const sendOutgoingAttachments = useCallback(
    async (pendingId: string, body: string, pending: ComposerPendingAttachment[], isRetry: boolean) => {
      if (!conversationId || !userId) return;

      const attachmentIds = pending.map((item) => item.id);
      const optimisticBody = body.trim();

      setOutgoingUploadByMessageId((current) => ({
        ...current,
        [pendingId]: initialUploadStates(attachmentIds, isRetry ? 'retrying' : 'uploading'),
      }));

      if (!clientSendIdRef.current || !isRetry) {
        clientSendIdRef.current = createConversationClientSendId();
      }

      try {
        await sendAttachment.mutateAsync({
          items: pending.map((item) => ({
            localFile: item.attachment,
            kindHint: item.kindHint,
            prepared: item.prepared,
          })),
          attachmentIds,
          caption: optimisticBody,
          clientSendId: clientSendIdRef.current ?? createConversationClientSendId(),
          shouldCancel: () => cancelUploadRef.current,
          onAttachmentStateChange: (attachmentId, state) => {
            setOutgoingAttachmentState(pendingId, attachmentId, state);
          },
          onUploadProgress: (fraction) => {
            for (const attachmentId of attachmentIds) {
              setOutgoingAttachmentState(pendingId, attachmentId, {
                phase: 'uploading',
                progress: fraction,
              });
            }
          },
          pendingId,
          optimisticBody,
        });
      } catch (error) {
        if (!isConversationUploadCancelledError(error)) {
          setOutgoingUploadByMessageId((current) => {
            const perAttachment = current[pendingId];
            if (!perAttachment) return current;
            const next: Record<string, ConversationAttachmentUploadState> = { ...perAttachment };
            for (const attachmentId of attachmentIds) {
              if (next[attachmentId]?.phase !== 'failed') {
                next[attachmentId] = {
                  phase: 'failed',
                  errorMessage: 'Could not send',
                };
              }
            }
            return { ...current, [pendingId]: next };
          });
        }
        throw error;
      }

      clearOutgoingUploadState(pendingId);
      clientSendIdRef.current = null;
    },
    [clearOutgoingUploadState, conversationId, sendAttachment, setOutgoingAttachmentState, userId],
  );

  const executeComposerSend = async (body: string, pending: ComposerPendingAttachment[]) => {
    if (!conversationId || !userId || sendLockRef.current) return;

    assertConversationMessageSendable(body, pending.length);

    sendLockRef.current = true;
    cancelUploadRef.current = false;
    const pendingId = createPendingMessageId();

    try {
      if (pending.length === 0) {
        await sendText.mutateAsync({
          body,
          pendingId,
          replyToMessageId: replyTarget?.messageId ?? null,
        });
        setReplyTarget(null);
      } else {
        scrollToLatest();
        await sendOutgoingAttachments(pendingId, body, pending, false);
        scrollToLatest();
      }
    } catch (error) {
      if (isConversationUploadCancelledError(error)) {
        clearOutgoingUploadState(pendingId);
        clientSendIdRef.current = null;
        toast.info('Upload cancelled.');
      }
      throw error;
    } finally {
      sendLockRef.current = false;
    }
  };

  const onComposerSend = async (body: string, pending: ComposerPendingAttachment[]) => {
    try {
      await gateChatSend(() => executeComposerSend(body, pending));
    } catch (error) {
      if (isChatSendBlockedByProfilePhoto(error)) openCapture();
      else if (!(error instanceof Error && error.message === 'Upload cancelled.')) {
        toast.error(error instanceof Error ? error.message : 'Could not send.');
      }
    }
  };

  const onShareCurrentLocation = useCallback(async () => {
    if (!conversationId || !userId || sharingLocation || sendLockRef.current) return;

    setSharingLocation(true);
    try {
      const positionResult = await requestPosition({ fresh: true });
      if (!positionResult.ok) {
        toast.warning(
          positionErrorMessage(positionResult, 'Allow location in your browser settings and try again.'),
        );
        return;
      }

      const body = formatSharedLocationMessageBody(positionResult.position);
      const pendingId = createPendingMessageId();

      await gateChatSend(async () => {
        if (sendLockRef.current) return;
        sendLockRef.current = true;
        try {
          await sendText.mutateAsync({ body, pendingId });
        } finally {
          sendLockRef.current = false;
        }
      });
    } catch (error) {
      if (isChatSendBlockedByProfilePhoto(error)) openCapture();
      else {
        toast.error(error instanceof Error ? error.message : 'Could not share location.');
      }
    } finally {
      setSharingLocation(false);
    }
  }, [conversationId, gateChatSend, sendText, sharingLocation, userId, isChatSendBlockedByProfilePhoto]);

  const composerSending = sendText.isPending || sendAttachment.isPending;

  if (!id) {
    return (
      <Screen className="px-5 pt-4">
        <InlineError message="Invalid conversation link." />
      </Screen>
    );
  }

  if (conversation.isPending) {
    return (
      <Screen>
        <ConversationScreenSkeleton />
      </Screen>
    );
  }
  if (conversation.isError || !conversation.data) {
    return (
      <Screen className="px-5 pt-4">
        <InlineError
          message={conversation.error instanceof Error ? conversation.error.message : 'Conversation not found.'}
        />
      </Screen>
    );
  }

  const messagingEnabled = conversation.data.messagingEnabled;

  return (
    <Screen className="relative min-h-[100dvh] overflow-hidden">
      <ConversationHeader
        counterpartyName={conversation.data.counterpartyDisplayName}
        counterpartyAvatarPath={conversation.data.counterpartyAvatarPath}
        requestTitle={conversation.data.requestTitle}
        groupMemberSubtitle={isGistGroupChat ? gistSenderSubtitle : groupMemberSubtitle}
        isGistGroupChat={isGistGroupChat}
        gistFeel={conversation.data.gistFeel}
        onBack={goBack}
      />

      {pinnedMessage ? (
        <ConversationPinnedBar
          excerpt={gistQuoteExcerpt(pinnedMessage)}
          onPress={() => void jumpToMessage(pinnedMessage.id)}
        />
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-3 pb-[calc(6.25rem+env(safe-area-inset-bottom,0px))]">
        {messages.isPending && rows.length === 0 ? <ConversationMessagesSkeleton /> : null}
        <div className="flex flex-col gap-2">
          {rows.map((message, index) => {
            const isOutgoing = message.senderId === userId;
            const centeredTimeline =
              isProjectGroupAnnouncementMessage(message) ||
              (isGroupThread && isSystemMessage(message));
            return (
            <div
              key={message.id}
              id={`conversation-message-${message.id}`}
              className={cn(
                'flex w-full flex-col',
                centeredTimeline
                  ? 'items-center'
                  : isGroupThread
                    ? 'items-stretch'
                    : isOutgoing
                      ? 'items-end'
                      : 'items-start',
              )}
            >
              {shouldShowChatDaySeparatorChronological(rows, index) ? (
                <ConversationDateSeparator label={formatAgo(message.createdAt)} />
              ) : null}
              <ConversationMessageItem
                message={message}
                isOutgoing={isOutgoing}
                viewerUserId={userId}
                outgoingUploadStateByAttachmentId={outgoingUploadByMessageId[message.id]}
                isProjectGroupChat={isGroupThread}
                senderDisplayNameByUserId={senderDisplayNameByUserId}
                onJumpToMessage={(messageId) => void jumpToMessage(messageId)}
                groupChat={
                  isGroupThread
                    ? {
                        gistOwnerUserId: isGistGroupChat ? gistOwnerUserId : undefined,
                        openMenuMessageId: openGroupMenuMessageId,
                        onOpenMenuMessageId: setOpenGroupMenuMessageId,
                        onOpenSenderProfile: (senderId) =>
                          void openSenderProfile(senderId, message),
                        onReply: startReply,
                        onCopy: (row) => void copyMessage(row),
                        onDelete: isGistGroupChat
                          ? (messageId) => void deleteGistMessage(messageId)
                          : undefined,
                        onPin: isGistGroupChat
                          ? (messageId) => void pinGistMessage(messageId)
                          : undefined,
                      }
                    : null
                }
              />
            </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col pb-[max(0px,env(safe-area-inset-bottom))]">
        <div className="pointer-events-auto flex w-full flex-col bg-gradient-to-t from-canvas from-70% to-transparent pt-4">
          {messagingEnabled && !photoReady ? (
            <div className="flex flex-col gap-3 px-4 pb-2">
              <ProfilePhotoCaptureContent
                variant="chat"
                compact
                avatarPath={profile.data?.avatar_path}
                displayName={profile.data?.display_name}
                error={capturePhoto.error}
              />
              <Button
                label={captureButtonLabel}
                size="lg"
                variant="secondary"
                loading={capturePhoto.isPending}
                onClick={openCapture}
              />
            </div>
          ) : null}
          <ConversationComposer
            onSend={onComposerSend}
            onShareCurrentLocation={messagingEnabled && photoReady ? onShareCurrentLocation : undefined}
            sending={composerSending}
            sharingLocation={sharingLocation}
            disabled={!messagingEnabled}
            disabledHint="Messaging is read-only for this conversation."
            replyTarget={isGistGroupChat ? replyTarget : null}
            onClearReply={isGistGroupChat ? () => setReplyTarget(null) : undefined}
          />
        </div>
      </div>

      <PersonProfileSheet
        open={profilePreview !== null}
        profile={profilePreview}
        onClose={() => setProfilePreview(null)}
      />

      {captureOpen && userId ? (
        <LiveProfilePhotoCapture
          onClose={() => setCaptureOpen(false)}
          onCaptured={(bytes) => {
            void (async () => {
              await uploadLiveProfilePhoto(userId, bytes);
              setCaptureOpen(false);
              await resumePendingSend();
            })();
          }}
        />
      ) : null}
    </Screen>
  );
}