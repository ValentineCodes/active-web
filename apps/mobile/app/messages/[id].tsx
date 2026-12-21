import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, FlatList, Platform, Text, View } from 'react-native';
import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { Redirect, router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import {
  ConversationComposer,
  composerPendingFromOutgoingMessage,
  type ComposerPendingAttachment,
  type ComposerReplyTarget,
} from '@/components/conversation/ConversationComposer';
import { GroupChatMessageActionsSheet } from '@/components/conversation/GroupChatMessageActionsSheet';
import { groupChatIncomingClusterIdentities } from '@/components/conversation/group-chat-incoming-cluster';
import type { GroupChatThreadActions } from '@/components/conversation/group-chat-thread-actions';
import { PersonProfileBottomSheet } from '@/components/PersonProfileBottomSheet';
import { ReportIssueModal } from '@/components/ReportIssueModal';
import { ConversationHeader } from '@/components/conversation/ConversationHeader';
import { GistGroupEmptyChat } from '@/components/conversation/GistGroupEmptyChat';
import { ProjectChatHeaderMenu } from '@/components/conversation/ProjectChatHeaderMenu';
import { RequestChatHeaderMenu } from '@/components/conversation/RequestChatHeaderMenu';
import { ConversationDateSeparator } from '@/components/conversation/ConversationDateSeparator';
import { ConversationMessageItem } from '@/components/conversation/ConversationMessageItem';
import { shouldShowChatDaySeparator } from '@/features/requests/chat-day-separators';
import { ProfilePhotoCaptureContent } from '@/components/profile/ProfilePhotoCaptureContent';
import { Button } from '@/components/ui/Button';
import { KeyboardStickyFooter } from '@/components/ui/KeyboardStickyFooter';
import { Screen } from '@/components/ui/Screen';
import { ConversationMessagesSkeleton } from '@/components/ui/content-skeletons';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/StateView';
import { useQueryErrorToast } from '@/lib/query/use-query-error-toast';
import { useUserId } from '@/features/auth/session';
import { useMarkConversationReadWhenVisible } from '@/features/requests/conversation-inbox-api';
import {
  createPendingMessageId,
  invalidateConversationInboxQueries,
  removeMessageFromCache,
  useLiveConversationMessages,
  useRequestConversationFocus,
  useRequestMessages,
  useRequestResponseStatus,
  useResolvedRequestConversation,
  useSendRequestMessage,
  useSendRequestMessageAttachment,
  type RequestMessage,
} from '@/features/requests/conversation-api';
import { abortConversationAttachmentMessage } from '@/features/requests/conversation-attachment-upload';
import {
  assertConversationMessageSendable,
  createConversationClientSendId,
} from '@/features/requests/conversation-message-send';
import {
  initialUploadStates,
  isConversationUploadCancelledError,
  type ConversationAttachmentUploadState,
} from '@/features/requests/conversation-attachment-upload-state';
import { showAppToast } from '@/lib/toast';
import { useEngagement } from '@/features/requests/requester-api';
import {
  closeRequestConversation,
  reopenRequestConversation,
  reportRequestChatMessage,
} from '@/features/requests/request-conversation-chat-api';
import { conversationMessageCopyText } from '@/features/requests/conversation-message-copy-text';
import * as Clipboard from 'expo-clipboard';
import { conversationQuoteExcerpt } from '@/features/requests/conversation-quote-excerpt';
import { profileQueryOptions } from '@/features/profile/api';
import { marketplaceReportReasonFromIssueId } from '@/features/social/map-marketplace-report-reason';
import { GROUP_CHAT_MESSAGE_REPORT_ISSUES } from '@/features/support/report-issue-options';
import { ConversationChatStatusBanner } from '@/components/conversation/ConversationChatStatusBanner';
import { useChatSendGate } from '@/features/profile/use-chat-send-gate';
import { queryKeys } from '@/lib/query/keys';
import { useColors } from '@/theme';

function outgoingMessageUploadFailed(
  states: Record<string, ConversationAttachmentUploadState> | undefined,
): boolean {
  if (!states) return false;
  return Object.values(states).some((state) => state.phase === 'failed');
}

export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useUserId();
  const colors = useColors();
  const listRef = useRef<FlatList<RequestMessage>>(null);
  const queryClient = useQueryClient();
  const navigation = useNavigation();

  const conversation = useResolvedRequestConversation(id);
  const responseStatus = useRequestResponseStatus(
    conversation.data?.responseId,
    conversation.data?.conversationKind === 'request',
  );
  const conversationId = conversation.data?.conversationId;
  const requestId = conversation.data?.requestId ?? '';
  const engagement = useEngagement(
    requestId,
    Boolean(conversation.data && !conversation.data.isPreHandshake),
  );

  const messagesQuery = useRequestMessages(conversationId);
  useQueryErrorToast(conversation, { enabled: conversation.isError });
  useQueryErrorToast(engagement, {
    enabled: Boolean(conversation.data && !conversation.data.isPreHandshake && engagement.isError),
  });
  useQueryErrorToast(messagesQuery, {
    enabled: Boolean(conversationId && messagesQuery.isError),
  });
  const sendMessage = useSendRequestMessage(conversationId ?? '', requestId);
  const sendAttachment = useSendRequestMessageAttachment(conversationId ?? '', requestId);
  const {
    profile,
    photoReady,
    capturePhoto,
    permissionBlocked,
    captureButtonLabel,
    gateChatSend,
    runCapture,
    openCameraSettings,
  } = useChatSendGate();
  const [threadFocused, setThreadFocused] = useState(false);

  const threadVisible =
    threadFocused && Boolean(conversationId) && messagesQuery.isSuccess && !messagesQuery.isPending;

  useLiveConversationMessages(
    conversationId,
    requestId,
    threadVisible,
    conversation.data?.counterpartyDisplayName ?? engagement.data?.counterparty_display_name,
  );
  useMarkConversationReadWhenVisible(conversationId, userId, threadVisible);
  useRequestConversationFocus(conversationId, threadVisible);

  const sendLockRef = useRef(false);
  const cancelUploadRef = useRef(false);
  const clientSendIdRef = useRef<string | null>(null);
  const reservedServerMessageIdRef = useRef<Record<string, string>>({});
  const [outgoingUploadByMessageId, setOutgoingUploadByMessageId] = useState<
    Record<string, Record<string, ConversationAttachmentUploadState>>
  >({});
  const [replyTarget, setReplyTarget] = useState<ComposerReplyTarget | null>(null);
  const [openMenuMessageId, setOpenMenuMessageId] = useState<string | null>(null);
  const [reportChatMessage, setReportChatMessage] = useState<RequestMessage | null>(null);
  const profileSheetRef = useRef<BottomSheetModal>(null);
  const [profileSheetUserId, setProfileSheetUserId] = useState<string | null>(null);
  const [profileSheetHint, setProfileSheetHint] = useState<{
    displayName: string | null;
    avatarPath: string | null;
    identityVerified: boolean;
  } | null>(null);
  const [profileSheetLoaded, setProfileSheetLoaded] = useState<{
    displayName: string | null;
    avatarPath: string | null;
    bio: string | null;
    ratingAverage: number | null;
    ratingCount: number | null;
    completionPercent: number | null;
    identityVerified: boolean;
  } | null>(null);

  const clearOutgoingUploadState = useCallback((messageId: string) => {
    setOutgoingUploadByMessageId((current) => {
      if (!current[messageId]) return current;
      const next = { ...current };
      delete next[messageId];
      return next;
    });
    delete reservedServerMessageIdRef.current[messageId];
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

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      // `inactive` fires for keyboard, Control Center, etc. — only cancel when app backgrounds.
      if (nextState === 'background' && sendLockRef.current) {
        cancelUploadRef.current = true;
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const unsubscribe = navigation.addListener('blur', () => {
      if (sendLockRef.current) {
        cancelUploadRef.current = true;
      }
    });
    return unsubscribe;
  }, [navigation]);

  useFocusEffect(
    useCallback(() => {
      setThreadFocused(true);
      if (!conversationId) return;
      void queryClient.refetchQueries({
        queryKey: queryKeys.requestMessages(conversationId),
        type: 'active',
      });
      return () => {
        setThreadFocused(false);
      };
    }, [conversationId, queryClient]),
  );

  const loadOlder = useCallback(() => {
    if (!messagesQuery.hasNextPage || messagesQuery.isFetchingNextPage) return;
    void messagesQuery.fetchNextPage();
  }, [messagesQuery]);

  const scrollToLatest = () => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const sendOutgoingAttachments = useCallback(
    async (
      pendingId: string,
      body: string,
      pending: ComposerPendingAttachment[],
      isRetry: boolean,
    ) => {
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
          onMessageReserved: (serverMessageId) => {
            reservedServerMessageIdRef.current[pendingId] = serverMessageId;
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
        await sendMessage.mutateAsync({
          body,
          pendingId,
          replyToMessageId: replyTarget?.messageId ?? null,
        });
        setReplyTarget(null);
      } else {
        scrollToLatest();
        await sendOutgoingAttachments(pendingId, body, pending, false);
      }
      scrollToLatest();
    } catch (error) {
      if (isConversationUploadCancelledError(error)) {
        clearOutgoingUploadState(pendingId);
        clientSendIdRef.current = null;
        showAppToast('Upload cancelled.', 'info');
      }
      throw error;
    } finally {
      sendLockRef.current = false;
    }
  };

  const onComposerSend = async (body: string, pending: ComposerPendingAttachment[]) => {
    await gateChatSend(() => executeComposerSend(body, pending));
  };

  const retryOutgoingMessage = useCallback(
    async (message: RequestMessage) => {
      if (!conversationId || sendLockRef.current) return;

      sendLockRef.current = true;
      cancelUploadRef.current = false;

      try {
        const pending = composerPendingFromOutgoingMessage(message);
        await sendOutgoingAttachments(message.id, message.body, pending, true);
        scrollToLatest();
      } catch (error) {
        if (isConversationUploadCancelledError(error)) {
          clearOutgoingUploadState(message.id);
          clientSendIdRef.current = null;
          showAppToast('Upload cancelled.', 'info');
        }
      } finally {
        sendLockRef.current = false;
      }
    },
    [clearOutgoingUploadState, conversationId, sendOutgoingAttachments],
  );

  const deleteOutgoingMessage = useCallback(
    async (message: RequestMessage) => {
      if (!conversationId) return;

      cancelUploadRef.current = true;
      const serverMessageId = reservedServerMessageIdRef.current[message.id];
      removeMessageFromCache(queryClient, conversationId, message.id);
      clearOutgoingUploadState(message.id);

      if (serverMessageId) {
        try {
          await abortConversationAttachmentMessage(serverMessageId);
        } catch {
          showAppToast('Could not remove this message.', 'warning');
        }
      }
    },
    [clearOutgoingUploadState, conversationId, queryClient],
  );

  const [requestChatCloseLoading, setRequestChatCloseLoading] = useState(false);
  const [requestChatReopenLoading, setRequestChatReopenLoading] = useState(false);

  const refreshRequestConversationState = useCallback(() => {
    if (!conversationId) return;
    void queryClient.invalidateQueries({
      queryKey: queryKeys.resolvedRequestConversation(conversationId),
    });
    invalidateConversationInboxQueries(queryClient);
  }, [conversationId, queryClient]);

  const runCloseRequestChat = useCallback(async () => {
    if (!conversationId) return;
    setRequestChatCloseLoading(true);
    try {
      await closeRequestConversation(conversationId);
      refreshRequestConversationState();
      showAppToast('Chat closed. Members can read messages but cannot send new ones.', 'success');
    } catch (error) {
      showAppToast(error instanceof Error ? error.message : 'Could not close chat.', 'warning');
    } finally {
      setRequestChatCloseLoading(false);
    }
  }, [conversationId, refreshRequestConversationState]);

  const promptCloseRequestChat = useCallback(() => {
    Alert.alert(
      'Close chat?',
      'They will be notified. Everyone can still read messages, but no one will be able to send new ones until you reopen the chat.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Close chat',
          style: 'destructive',
          onPress: () => void runCloseRequestChat(),
        },
      ],
    );
  }, [runCloseRequestChat]);

  const reopenRequestChatForOwner = useCallback(() => {
    if (!conversationId) return;
    void (async () => {
      setRequestChatReopenLoading(true);
      try {
        await reopenRequestConversation(conversationId);
        refreshRequestConversationState();
        showAppToast('Chat reopened.', 'success');
      } catch (error) {
        showAppToast(
          error instanceof Error ? error.message : 'Could not reopen chat.',
          'warning',
        );
      } finally {
        setRequestChatReopenLoading(false);
      }
    })();
  }, [conversationId, refreshRequestConversationState]);

  const messagingEnabled = conversation.data?.messagingEnabled ?? false;
  const requestChatClosed =
    conversation.data?.conversationKind === 'request' &&
    conversation.data.chatAccessMode === 'closed';
  const withdrawnBannerLabel =
    conversation.data?.conversationKind === 'request' &&
    !messagingEnabled &&
    !requestChatClosed &&
    responseStatus.data === 'withdrawn'
      ? userId === conversation.data.selectedUserId
        ? "You've withdrawn your response"
        : `${conversation.data.counterpartyDisplayName?.trim() || 'This worker'} has withdrawn their response`
      : null;
  const isPreHandshake = conversation.data?.isPreHandshake ?? false;
  const composerSending = sendMessage.isPending;
  const messages = messagesQuery.messages;

  const conversationKind = conversation.data?.conversationKind;
  const isRequestChat = conversationKind === 'request';
  const isDirectPrivateChat =
    isRequestChat || conversationKind === 'project_prehandshake';
  const usesGroupBubbleLayout = isDirectPrivateChat;

  const incomingClusterIdentities = useMemo(
    () =>
      usesGroupBubbleLayout
        ? groupChatIncomingClusterIdentities(messages, userId, {
            hideSenderNames: isDirectPrivateChat,
            hideSenderAvatars: isDirectPrivateChat,
          })
        : [],
    [isDirectPrivateChat, messages, userId, usesGroupBubbleLayout],
  );

  const replyAuthorLabel = useCallback(
    (message: RequestMessage) => {
      if (userId && message.senderId === userId) return 'You';
      const name = message.senderDisplayName?.trim() ?? null;
      return name ?? conversation.data?.counterpartyDisplayName?.trim() ?? 'Member';
    },
    [conversation.data?.counterpartyDisplayName, userId],
  );

  const startReply = useCallback(
    (message: RequestMessage) => {
      setReplyTarget({
        messageId: message.id,
        authorLabel: replyAuthorLabel(message),
        excerpt: conversationQuoteExcerpt(message).slice(0, 120),
      });
    },
    [replyAuthorLabel],
  );

  const copyMessage = useCallback((message: RequestMessage) => {
    const text = conversationMessageCopyText(message);
    if (!text.trim()) {
      showAppToast('Nothing to copy.', 'warning');
      return;
    }
    void Clipboard.setStringAsync(text)
      .then(() => showAppToast('Copied.', 'success'))
      .catch(() => showAppToast('Could not copy.', 'danger'));
  }, []);

  const openSenderProfile = useCallback(
    (senderId: string, hint?: RequestMessage) => {
      if (!senderId || senderId === userId) return;
      const thread = conversation.data;
      const displayName =
        hint?.senderDisplayName?.trim() ??
        (senderId === thread?.counterpartyId ? thread.counterpartyDisplayName : null);
      const avatarPath =
        hint?.senderAvatarPath ??
        (senderId === thread?.counterpartyId ? thread.counterpartyAvatarPath : null);
      const identityVerified =
        senderId === thread?.counterpartyId ? thread.counterpartyIdentityVerified : false;

      setProfileSheetUserId(senderId);
      setProfileSheetHint({ displayName, avatarPath, identityVerified });
      setProfileSheetLoaded(null);
      profileSheetRef.current?.present();

      void (async () => {
        try {
          const row = await queryClient.fetchQuery(profileQueryOptions(senderId));
          setProfileSheetLoaded({
            displayName: row.display_name,
            avatarPath: row.avatar_path,
            bio: row.bio,
            ratingAverage: row.rating_average,
            ratingCount: row.rating_count,
            completionPercent: null,
            identityVerified: profileSheetHint?.identityVerified ?? false,
          });
        } catch {
          // Keep header hint from the message.
        }
      })();
    },
    [conversation.data, queryClient, userId],
  );

  const groupChatThreadActions = useMemo((): GroupChatThreadActions | null => {
    if (!usesGroupBubbleLayout) return null;
    return {
      openMenuMessageId: openMenuMessageId,
      onOpenMenuMessageId: setOpenMenuMessageId,
      onOpenSenderProfile: (senderId, hint) => openSenderProfile(senderId, hint),
      onReply: startReply,
      onCopy: (row) => void copyMessage(row),
      isDirectPrivateChat,
      onReportMessage: (message) => setReportChatMessage(message),
    };
  }, [
    copyMessage,
    isDirectPrivateChat,
    openMenuMessageId,
    openSenderProfile,
    startReply,
    usesGroupBubbleLayout,
  ]);

  const menuMessage = useMemo(() => {
    if (!openMenuMessageId) return null;
    return messages.find((row) => row.id === openMenuMessageId) ?? null;
  }, [messages, openMenuMessageId]);

  const submitChatMessageReport = useCallback(
    async (payload: { issueId: string; comment: string }) => {
      const message = reportChatMessage;
      if (!message) return;
      try {
        await reportRequestChatMessage(
          message.id,
          marketplaceReportReasonFromIssueId(payload.issueId),
          payload.comment,
        );
        showAppToast('Report submitted.', 'success');
        setReportChatMessage(null);
      } catch (error) {
        showAppToast(
          error instanceof Error ? error.message : 'Could not submit report.',
          'danger',
        );
      }
    },
    [reportChatMessage],
  );

  const renderMessage = useCallback(
    ({ item, index }: { item: RequestMessage; index: number }) => (
      <View className="gap-2">
        {shouldShowChatDaySeparator(messages, index) ? (
          <ConversationDateSeparator iso={item.createdAt} />
        ) : null}
        <ConversationMessageItem
          message={item}
          isOutgoing={item.senderId === userId}
          viewerUserId={userId}
          directPrivateChat={isDirectPrivateChat}
          counterpartyDisplayName={conversation.data?.counterpartyDisplayName}
          groupChat={groupChatThreadActions}
          incomingClusterIdentity={usesGroupBubbleLayout ? incomingClusterIdentities[index] : undefined}
          outgoingUploadStateByAttachmentId={outgoingUploadByMessageId[item.id]}
          onRetryOutgoing={
            outgoingMessageUploadFailed(outgoingUploadByMessageId[item.id])
              ? () => void gateChatSend(() => retryOutgoingMessage(item))
              : undefined
          }
          onDeleteOutgoing={
            outgoingMessageUploadFailed(outgoingUploadByMessageId[item.id])
              ? () => void deleteOutgoingMessage(item)
              : undefined
          }
        />
      </View>
    ),
    [
      conversation.data?.counterpartyDisplayName,
      deleteOutgoingMessage,
      gateChatSend,
      groupChatThreadActions,
      incomingClusterIdentities,
      isDirectPrivateChat,
      messages,
      outgoingUploadByMessageId,
      retryOutgoingMessage,
      userId,
      usesGroupBubbleLayout,
    ],
  );

  const listFooter = useCallback(
    () => (
      <View className="gap-2">
        {!messagingEnabled && !requestChatClosed ? (
          <View className="mb-2 rounded-xl border border-hairline bg-elevated px-4 py-3">
            <Text className="text-center text-sm text-muted">
              {isPreHandshake
                ? 'This discussion is closed. You can read past messages here.'
                : 'This request is closed. You can read past messages here.'}
            </Text>
          </View>
        ) : null}
        {messagesQuery.isFetchingNextPage ? (
          <View className="px-4 py-2">
            <SkeletonBlock className="mx-auto h-8 w-32 rounded-lg" />
          </View>
        ) : null}
      </View>
    ),
    [isPreHandshake, messagesQuery.isFetchingNextPage, messagingEnabled, requestChatClosed],
  );

  const awaitingEngagement =
    conversation.data && !conversation.data.isPreHandshake && engagement.isPending;

  if (conversation.isPending || awaitingEngagement) {
    return (
      <Screen edges={['top']}>
        <ConversationHeader
          counterpartyName={null}
          counterpartyAvatarPath={null}
          requestTitle=""
          onBack={() => router.back()}
        />
        <ConversationMessagesSkeleton />
      </Screen>
    );
  }

  if (!conversation.data) {
    return (
      <Screen edges={['top']}>
        <ConversationHeader
          counterpartyName={null}
          counterpartyAvatarPath={null}
          requestTitle="Chat"
          onBack={() => router.back()}
        />
        <EmptyState
          icon="lock-closed-outline"
          title={conversation.isError ? 'Could not load chat' : 'Chat not available'}
          message={
            conversation.isError
              ? 'Go back and open this conversation again.'
              : 'This conversation is not available or you do not have access to it.'
          }
          action={{ label: 'Go back', onPress: () => router.back() }}
        />
      </Screen>
    );
  }

  if (!conversation.data.isPreHandshake && engagement.isSuccess && !engagement.data) {
    return <Redirect href={`/request/${requestId}`} />;
  }

  const thread = conversation.data;
  const isProjectChat =
    conversationKind === 'project_prehandshake' || conversationKind === 'project_group';
  const viewerIsRequestOwner = userId === thread.requesterId;
  const viewerIsResponder = userId === thread.selectedUserId;
  const awaitingRequesterMessage =
    thread.isPreHandshake &&
    !thread.messagingEnabled &&
    !requestChatClosed &&
    !withdrawnBannerLabel &&
    viewerIsResponder;
  const headerStatusLabel = withdrawnBannerLabel
    ? null
    : thread.isPreHandshake && !thread.messagingEnabled && !requestChatClosed
      ? awaitingRequesterMessage
        ? 'Waiting for them to message you'
        : 'This discussion is closed'
      : null;

  return (
    <Screen edges={['top']} className="flex-1">
      <ConversationHeader
        counterpartyName={thread.counterpartyDisplayName}
        counterpartyAvatarPath={thread.counterpartyAvatarPath}
        counterpartyIdentityVerified={thread.counterpartyIdentityVerified}
        requestTitle={thread.requestTitle}
        statusLabel={headerStatusLabel}
        onBack={() => router.back()}
        actions={
          isRequestChat ? (
            <RequestChatHeaderMenu
              viewerIsOwner={viewerIsRequestOwner}
              chatAccessMode={thread.chatAccessMode}
              onGoToRequest={() => router.push(`/request/${requestId}`)}
              onRequestCloseChat={promptCloseRequestChat}
              onReopenChat={reopenRequestChatForOwner}
            />
          ) : isProjectChat ? (
            <ProjectChatHeaderMenu onGoToProject={() => router.push(`/project/${requestId}`)} />
          ) : null
        }
      />

      <KeyboardStickyFooter
        className="flex-1"
        footer={
          <View>
            {withdrawnBannerLabel ? (
              <ConversationChatStatusBanner variant="closed" label={withdrawnBannerLabel} />
            ) : requestChatClosed ? (
              viewerIsRequestOwner ? (
                <View className="border-t border-hairline px-4 py-3">
                  <Button
                    label="Reopen chat"
                    size="lg"
                    variant="secondary"
                    loading={requestChatReopenLoading}
                    onPress={reopenRequestChatForOwner}
                  />
                </View>
              ) : (
                <ConversationChatStatusBanner variant="closed" />
              )
            ) : thread.messagingEnabled && !photoReady ? (
              <View className="gap-3 border-t border-hairline px-4 pb-2 pt-4">
                <ProfilePhotoCaptureContent
                  variant="chat"
                  compact
                  avatarPath={profile.data?.avatar_path}
                  displayName={profile.data?.display_name}
                  error={capturePhoto.isError ? capturePhoto.error : null}
                  permissionBlocked={permissionBlocked}
                />
                <Button
                  label={captureButtonLabel}
                  size="lg"
                  variant="secondary"
                  loading={capturePhoto.isPending}
                  className="self-center border border-hairline px-8 shadow-lg"
                  icon={permissionBlocked ? 'settings-outline' : undefined}
                  onPress={() => {
                    if (permissionBlocked) {
                      openCameraSettings();
                      return;
                    }
                    void runCapture();
                  }}
                />
              </View>
            ) : (
              <ConversationComposer
                onSend={onComposerSend}
                sending={composerSending}
                disabled={!thread.messagingEnabled}
                disabledHint={
                  awaitingRequesterMessage
                    ? 'You can reply after they send a message'
                    : thread.isPreHandshake
                      ? 'This discussion is closed'
                      : 'This request is closed'
                }
                replyTarget={groupChatThreadActions ? replyTarget : null}
                onClearReply={groupChatThreadActions ? () => setReplyTarget(null) : undefined}
              />
            )}
          </View>
        }
      >
        {messagesQuery.isPending ? (
          <ConversationMessagesSkeleton />
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            inverted
            automaticallyAdjustKeyboardInsets={false}
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={18}
            maxToRenderPerBatch={12}
            windowSize={9}
            removeClippedSubviews={Platform.OS === 'android'}
            maintainVisibleContentPosition={
              messages.length > 0
                ? { minIndexForVisible: 0, autoscrollToTopThreshold: 24 }
                : undefined
            }
            contentContainerClassName="gap-3 px-4 py-4"
            contentContainerStyle={
              messages.length === 0 ? { flexGrow: 1, justifyContent: 'center' } : undefined
            }
            onEndReached={loadOlder}
            onEndReachedThreshold={0.3}
            ListEmptyComponent={
              conversationKind === 'gist_group' ? (
                <GistGroupEmptyChat />
              ) : (
                <View className="items-center px-6">
                  <Text className="text-center text-base text-muted">
                    {messagingEnabled
                      ? 'Coordinate timing, location, and any last details for this request.'
                      : awaitingRequesterMessage
                        ? 'They will message you here when they want to discuss this request.'
                        : 'No messages in this conversation yet.'}
                  </Text>
                </View>
              )
            }
            ListFooterComponent={listFooter}
            renderItem={renderMessage}
          />
        )}
      </KeyboardStickyFooter>

      <GroupChatMessageActionsSheet
        message={menuMessage}
        viewerUserId={userId}
        threadActions={groupChatThreadActions}
        onClose={() => setOpenMenuMessageId(null)}
      />

      <ReportIssueModal
        visible={reportChatMessage !== null}
        issues={GROUP_CHAT_MESSAGE_REPORT_ISSUES}
        onClose={() => setReportChatMessage(null)}
        onSubmit={(payload) => void submitChatMessageReport(payload)}
      />

      {profileSheetUserId ? (
        <PersonProfileBottomSheet
          key={profileSheetUserId}
          sheetRef={profileSheetRef}
          userId={profileSheetUserId}
          displayName={profileSheetLoaded?.displayName ?? profileSheetHint?.displayName ?? null}
          avatarPath={profileSheetLoaded?.avatarPath ?? profileSheetHint?.avatarPath ?? null}
          bio={profileSheetLoaded?.bio}
          ratingAverage={profileSheetLoaded?.ratingAverage ?? null}
          ratingCount={profileSheetLoaded?.ratingCount ?? null}
          completionPercent={profileSheetLoaded?.completionPercent}
          identityVerified={
            profileSheetLoaded?.identityVerified ?? profileSheetHint?.identityVerified ?? false
          }
        />
      ) : null}
    </Screen>
  );
}
