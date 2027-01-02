'use client';

import { useKeyboardViewportFrame } from '@/lib/use-keyboard-viewport-frame';
import {
  leaveMessageThread,
  messageThreadHref,
  parseConversationReturnTo,
  returnToRestoresMessageConversationInbox,
} from '@/lib/conversation-navigation';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { ProfilePhotoCaptureContent } from '@/components/profile/ProfilePhotoCaptureContent';
import {
  ConversationComposer,
  composerPendingFromOutgoingMessage,
  type ComposerPendingAttachment,
  type ConversationComposerHandle,
  type ComposerReplyTarget,
} from '@/components/conversation/ConversationComposer';
import { ConversationChatStatusBanner } from '@/components/conversation/ConversationChatStatusBanner';
import { ConversationPinnedBar } from '@/components/conversation/ConversationPinnedBar';
import {
  PersonProfileSheet,
  type PersonProfilePreview,
} from '@/components/profile/PersonProfileSheet';
import { ConversationDateSeparator } from '@/components/conversation/ConversationDateSeparator';
import { GroupChatBlockMemberSheet } from '@/components/conversation/GroupChatBlockMemberSheet';
import { GroupChatMessageActionsSheet } from '@/components/conversation/GroupChatMessageActionsSheet';
import { GroupChatMessageReactionsSheet } from '@/components/conversation/GroupChatMessageReactionsSheet';
import { ReportIssueModal } from '@/components/support/ReportIssueModal';
import { ConversationHeader } from '@/components/conversation/ConversationHeader';
import { GistChatCloseConfirmModal } from '@/components/conversation/GistChatCloseConfirmModal';
import { GistChatLeaveConfirmModal } from '@/components/conversation/GistChatLeaveConfirmModal';
import { MessageConversationHideConfirmModal } from '@/components/conversation/MessageConversationHideConfirmModal';
import { GistGroupEmptyChat } from '@/components/conversation/GistGroupEmptyChat';
import { GistChatMemberHeaderMenu } from '@/components/conversation/GistChatMemberHeaderMenu';
import { GistChatOwnerHeaderMenu } from '@/components/conversation/GistChatOwnerHeaderMenu';
import { ProjectChatHeaderMenu } from '@/components/conversation/ProjectChatHeaderMenu';
import { RequestChatCloseConfirmModal } from '@/components/conversation/RequestChatCloseConfirmModal';
import { RequestChatHeaderMenu } from '@/components/conversation/RequestChatHeaderMenu';
import { ConversationMessageItem } from '@/components/conversation/ConversationMessageItem';
import { groupChatIncomingClusterIdentities } from '@/components/conversation/group-chat-incoming-cluster';
import {
  groupChatMessageMenuActions,
  type GroupChatThreadActions,
} from '@/components/conversation/group-chat-thread-actions';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import {
  ConversationMessagesSkeleton,
  ConversationScreenSkeleton,
} from '@/components/ui/content-skeletons';
import { InlineError } from '@/components/ui/StateView';
import { toUserMessage } from '@/lib/supabase/errors';
import { cn } from '@/lib/cn';
import { useRouteParam } from '@/lib/route-param';
import { useOptionalContextualAuth } from '@/features/auth/ContextualAuthProvider';
import { useOptionalUserId } from '@/features/auth/use-user-id';
import { useChatSendGate } from '@/features/profile/use-chat-send-gate';
import { pickProfilePhotoFile } from '@/features/profile/profile-photo-browse';
import {
  squareCropFileToJpegBytes,
  uploadProfilePhotoFromLibrary,
} from '@/features/profile/pick-profile-photo';
import { shouldShowChatDaySeparatorChronological } from '@/features/requests/chat-day-separators';
import { useConversationMessageListScroll } from '@/features/requests/conversation-message-list-scroll';
import { isProjectGroupAnnouncementMessage } from '@/features/projects/project-group-announcement';
import {
  createPendingMessageId,
  invalidateConversationInboxQueries,
  deleteOutboundTextMessage,
  queueGistEmojiReactionToggle,
  resendOutboundTextMessage,
  removeMessageFromCache,
  upsertMessageInCache,
  useConversationMutationQueueSync,
  useLiveConversationMessages,
  useConversationParticipationStatus,
  useResolvedRequestConversation,
  useRequestMessages,
  useSendRequestMessage,
  useSendRequestMessageAttachment,
} from '@/features/requests/conversation-api';
import { abortConversationAttachmentMessage } from '@/features/requests/conversation-attachment-upload';
import {
  blockGroupChatMemberLocally,
  isGistGroupChatBlockedSender,
  readGroupChatBlockedMemberIds,
  unblockGroupChatMemberLocally,
} from '@/features/gist/group-chat-blocked-members';
import {
  groupChatMessageReactionChips,
  type GroupChatQuickReactionEmoji,
} from '@/features/gist/group-chat-emoji-reactions';
import {
  hideGroupChatMessageLocally,
  readLocallyHiddenGroupChatMessageIds,
} from '@/features/gist/group-chat-local-hidden-messages';
import {
  fetchConversationMessagesAround,
  gistQuoteExcerpt,
  removeGistChatMember,
  restoreGistChatMember,
  reportGistGroupChatMessage,
  leaveGistChat,
  reopenGistChat,
  setGistChatAccessMode,
  setGistChatPinnedMessage,
} from '@/features/gist/gist-group-chat-api';
import { marketplaceReportReasonFromIssueId } from '@/features/social/map-marketplace-report-reason';
import { GROUP_CHAT_MESSAGE_REPORT_ISSUES } from '@/features/support/report-issue-options';
import {
  dismissPinnedMessageBar,
  readDismissedPinnedMessageId,
} from '@/features/gist/gist-pinned-bar-dismissal';
import { profileQueryOptions } from '@/features/profile/api';
import {
  personProfilePreviewFromMessageSender,
  personProfilePreviewFromProfileRow,
} from '@/features/profile/person-profile-preview';
import {
  CHAT_PROFILE_PHOTO_REQUIRED_USER_MESSAGE,
  isChatProfilePhotoRequiredForConversation,
} from '@/features/requests/chat-send-eligibility';
import {
  conversationParticipationApplies,
  responseWithdrawnChatBannerLabel,
  workerRejectionChatBannerLabel,
} from '@/features/requests/conversation-worker-rejection';
import { conversationMessageCopyText } from '@/features/requests/conversation-message-copy-text';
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
import {
  conversationMuteMenuAction,
  useMutedConversationIds,
  useSetConversationMuted,
} from '@/features/requests/conversation-mute-api';
import { ConversationMuteConfirmSheet } from '@/components/conversation/ConversationMuteConfirmSheet';
import { useMarkConversationReadWhenVisible } from '@/features/requests/conversation-inbox-api';
import {
  closeRequestConversation,
  reopenRequestConversation,
  reportRequestChatMessage,
} from '@/features/requests/request-conversation-chat-api';
import {
  clearMessageConversationInboxHidden,
  hideMessageConversationFromInbox,
} from '@/features/requests/message-conversation-inbox-hide-api';

function outgoingMessageUploadFailed(
  states: Record<string, ConversationAttachmentUploadState> | undefined,
): boolean {
  if (!states) return false;
  return Object.values(states).some((state) => state.phase === 'failed');
}

function outgoingMessageUploadBusy(
  states: Record<string, ConversationAttachmentUploadState> | undefined,
): boolean {
  if (!states) return false;
  return Object.values(states).some(
    (state) =>
      state.phase === 'preparing' || state.phase === 'uploading' || state.phase === 'retrying',
  );
}

export function ConversationPage() {
  const router = useRouter();
  const search = useSearchParams();
  const id = useRouteParam('id');
  const returnTo = parseConversationReturnTo(search.get('returnTo'));
  const queryClient = useQueryClient();
  const goBack = () => leaveMessageThread(router, returnTo);
  const userId = useOptionalUserId();
  const contextualAuth = useOptionalContextualAuth();
  useConversationMutationQueueSync(userId);
  const conversation = useResolvedRequestConversation(id);
  const conversationId = conversation.data?.conversationId;
  const participationStatus = useConversationParticipationStatus(conversation.data);

  useEffect(() => {
    if (!conversationId || !returnToRestoresMessageConversationInbox(returnTo)) return;
    void clearMessageConversationInboxHidden(conversationId).then(() => {
      invalidateConversationInboxQueries(queryClient);
    });
  }, [conversationId, queryClient, returnTo]);

  const requestId = conversation.data?.requestId ?? '';
  const messages = useRequestMessages(conversationId);
  const conversationKind = conversation.data?.conversationKind;
  const requiresProfilePhotoToSend = isChatProfilePhotoRequiredForConversation(conversationKind);
  const sendText = useSendRequestMessage(
    conversationId ?? '',
    requestId,
    requiresProfilePhotoToSend,
  );
  const sendAttachment = useSendRequestMessageAttachment(
    conversationId ?? '',
    requestId,
    requiresProfilePhotoToSend,
  );
  const {
    profile,
    gateChatSend,
    photoReady,
    captureButtonLabel,
    resumePendingSend,
    isChatSendBlockedByProfilePhoto,
  } = useChatSendGate();
  const [focused, setFocused] = useState(true);
  const [captureBusy, setCaptureBusy] = useState(false);
  const [captureError, setCaptureError] = useState<Error | null>(null);
  const [sharingLocation, setSharingLocation] = useState(false);
  const [replyTarget, setReplyTarget] = useState<ComposerReplyTarget | null>(null);
  const [scrollTargetMessageId, setScrollTargetMessageId] = useState<string | null>(null);
  const [profilePreview, setProfilePreview] = useState<PersonProfilePreview | null>(null);
  const [profileSheetLoading, setProfileSheetLoading] = useState(false);
  const [openGroupMenuMessageId, setOpenGroupMenuMessageId] = useState<string | null>(null);
  const [openGistReactionsMessageId, setOpenGistReactionsMessageId] = useState<string | null>(
    null,
  );
  const [locallyHiddenMessageIds, setLocallyHiddenMessageIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [blockedGroupMemberIds, setBlockedGroupMemberIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [reportChatMessage, setReportChatMessage] = useState<RequestMessage | null>(null);
  const [blockGistMemberMessage, setBlockGistMemberMessage] = useState<RequestMessage | null>(
    null,
  );
  const [blockingMember, setBlockingMember] = useState(false);

  const isGistGroupChat = conversationKind === 'gist_group';
  const isProjectGroupChat = conversationKind === 'project_group';
  const isRequestChat = conversationKind === 'request';
  const isProjectChat =
    conversationKind === 'project_prehandshake' || conversationKind === 'project_group';
  const isGroupThread = isGistGroupChat || isProjectGroupChat;
  const isDirectPrivateChat = isRequestChat || conversationKind === 'project_prehandshake';
  const usesGroupBubbleLayout = isGroupThread || isDirectPrivateChat;
  const withChatSendGate = useCallback(
    async (send: () => void | Promise<void>) => {
      if (!requiresProfilePhotoToSend) {
        await send();
        return;
      }
      await gateChatSend(send);
    },
    [gateChatSend, requiresProfilePhotoToSend],
  );
  const gistId = conversation.data?.gistId;
  const gistOwnerUserId = conversation.data?.requesterId ?? '';
  const groupMembers = useProjectGroupConversationMembers(conversationId, isProjectGroupChat);
  const groupMemberSubtitle = isProjectGroupChat
    ? formatGroupMemberNames(groupMemberLineLabels(groupMembers.data ?? [], userId ?? undefined))
    : null;
  const composerRef = useRef<ConversationComposerHandle>(null);
  const sendLockRef = useRef(false);
  const cancelUploadRef = useRef(false);
  const attachmentSendCancelledRef = useRef(false);
  const attachmentSendDraftRef = useRef<{
    pendingId: string;
    body: string;
    pending: ComposerPendingAttachment[];
  } | null>(null);
  const [attachmentSendUiLocked, setAttachmentSendUiLocked] = useState(false);
  const clientSendIdRef = useRef<string | null>(null);
  const reservedServerMessageIdRef = useRef<Record<string, string>>({});
  const [outgoingUploadByMessageId, setOutgoingUploadByMessageId] = useState<
    Record<string, Record<string, ConversationAttachmentUploadState>>
  >({});
  const composerChromeRef = useRef<HTMLDivElement>(null);
  const [composerInsetPx, setComposerInsetPx] = useState(100);
  const screenRef = useRef<HTMLDivElement>(null);
  const keyboardFrame = useKeyboardViewportFrame(screenRef);

  const openCapture = useCallback(() => {
    if (!userId || captureBusy) return;
    setCaptureError(null);
    void (async () => {
      const file = await pickProfilePhotoFile();
      if (!file) return;
      setCaptureBusy(true);
      try {
        const bytes = await squareCropFileToJpegBytes(file);
        await uploadProfilePhotoFromLibrary(userId, bytes);
        await profile.refetch();
        await resumePendingSend();
      } catch (error) {
        setCaptureError(error instanceof Error ? error : new Error('Could not save the photo.'));
      } finally {
        setCaptureBusy(false);
      }
    })();
  }, [captureBusy, profile, resumePendingSend, userId]);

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

  const threadVisible =
    focused && Boolean(conversationId) && conversation.isSuccess && !conversation.isPending;

  useMarkConversationReadWhenVisible(conversationId, userId ?? undefined, threadVisible);

  const gistGuestLivePreview = isGistGroupChat && Boolean(conversationId) && !userId;
  const liveConversationEnabled =
    Boolean(conversationId) && (Boolean(userId) || gistGuestLivePreview);
  useLiveConversationMessages(
    liveConversationEnabled ? conversationId : undefined,
    requestId,
    focused && liveConversationEnabled,
    conversation.data?.counterpartyDisplayName,
  );

  useEffect(() => {
    const onVis = () => setFocused(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const rows = messages.messagesChronological ?? [];
  const viewerGistChatBlockedAt = conversation.data?.viewerGistChatBlockedAt ?? null;
  const viewerGistChatBlocked = Boolean(viewerGistChatBlockedAt);
  const visibleRows = useMemo(() => {
    if (!viewerGistChatBlockedAt) return rows;
    const cutoffMs = Date.parse(viewerGistChatBlockedAt);
    if (!Number.isFinite(cutoffMs)) return rows;
    return rows.filter((message) => Date.parse(message.createdAt) <= cutoffMs);
  }, [rows, viewerGistChatBlockedAt]);

  const {
    messagesScrollRef,
    messagesContentRef,
    onMessagesScroll,
    scrollToLatest,
    markStickToBottomSmooth,
    endSmoothFollowToBottom,
  } = useConversationMessageListScroll({
    conversationId,
    messageCount: visibleRows.length,
    olderMessages: messages,
    scrollTargetMessageId,
    composerInsetPx,
  });

  useLayoutEffect(() => {
    const node = composerChromeRef.current;
    if (!node) return;

    const measure = () => {
      setComposerInsetPx(Math.max(72, Math.ceil(node.getBoundingClientRect().height)));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [conversationId]);

  useEffect(() => {
    if (!userId || !conversationId || !isGistGroupChat) {
      setLocallyHiddenMessageIds(new Set());
      return;
    }
    setLocallyHiddenMessageIds(readLocallyHiddenGroupChatMessageIds(userId, conversationId));
  }, [conversationId, isGistGroupChat, userId]);

  useEffect(() => {
    if (!conversationId || !isGistGroupChat) {
      setBlockedGroupMemberIds(new Set());
      return;
    }
    setBlockedGroupMemberIds(readGroupChatBlockedMemberIds(conversationId));
  }, [conversationId, isGistGroupChat]);

  const incomingClusterIdentities = useMemo(
    () =>
      usesGroupBubbleLayout
        ? groupChatIncomingClusterIdentities(visibleRows, userId, {
            hideSenderNames: isDirectPrivateChat,
            hideSenderAvatars: isDirectPrivateChat,
          })
        : [],
    [isDirectPrivateChat, usesGroupBubbleLayout, visibleRows, userId],
  );

  const senderDisplayNameByUserId = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of groupMembers.data ?? []) {
      const name = row.display_name?.trim();
      if (name) map.set(row.user_id, name);
    }
    for (const row of rows) {
      const name = row.senderDisplayName?.trim();
      if (name) map.set(row.senderId, name);
    }
    return map;
  }, [groupMembers.data, rows]);

  const senderAvatarPathByUserId = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const row of groupMembers.data ?? []) {
      if (row.avatar_path) map.set(row.user_id, row.avatar_path);
    }
    for (const row of rows) {
      if (row.senderAvatarPath) map.set(row.senderId, row.senderAvatarPath);
    }
    return map;
  }, [groupMembers.data, rows]);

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

  // `?message=` opens the thread at that message.
  const linkedMessageId = search.get('message');
  const openedLinkRef = useRef<string | null>(null);
  useEffect(() => {
    if (!linkedMessageId || !conversationId || rows.length === 0) return;
    if (openedLinkRef.current === linkedMessageId) return;
    openedLinkRef.current = linkedMessageId;
    if (rows.some((row) => row.id === linkedMessageId)) {
      setScrollTargetMessageId(linkedMessageId);
      return;
    }
    void jumpToMessage(linkedMessageId);
  }, [conversationId, jumpToMessage, linkedMessageId, rows]);

  const replyAuthorLabel = useCallback(
    (message: RequestMessage) => {
      if (userId && message.senderId === userId) return 'You';
      const name =
        message.senderDisplayName?.trim() ||
        senderDisplayNameByUserId.get(message.senderId)?.trim() ||
        null;
      return name ?? 'Member';
    },
    [senderDisplayNameByUserId, userId],
  );

  const resolveReplyAuthorName = useCallback(
    (replyToMessageId: string) => {
      const target = rows.find((row) => row.id === replyToMessageId);
      return target ? replyAuthorLabel(target) : null;
    },
    [replyAuthorLabel, rows],
  );

  const startReply = useCallback(
    (message: RequestMessage) => {
      setReplyTarget({
        messageId: message.id,
        authorLabel: replyAuthorLabel(message),
        excerpt: gistQuoteExcerpt(message).slice(0, 120),
      });
    },
    [replyAuthorLabel],
  );

  const copyMessage = useCallback((message: RequestMessage) => {
    const text = conversationMessageCopyText(message);
    if (!text.trim()) {
      toast.error('Nothing to copy.');
      return;
    }
    void copyTextToClipboard(text).then((copied) => {
      if (copied) toast.success('Copied.');
      else toast.error('Could not copy.');
    });
  }, []);

  const openSenderProfile = useCallback(
    (senderId: string, hint?: RequestMessage) => {
      setProfilePreview(
        personProfilePreviewFromMessageSender({
          senderId,
          senderDisplayName:
            hint?.senderDisplayName ?? senderDisplayNameByUserId.get(senderId),
          senderAvatarPath: hint?.senderAvatarPath,
        }),
      );
      setProfileSheetLoading(true);
      void (async () => {
        try {
          const row = await queryClient.fetchQuery(profileQueryOptions(senderId));
          setProfilePreview(personProfilePreviewFromProfileRow(row));
        } catch {
          // Keep message hint preview; PGRST116 sign-out runs inside profileQueryOptions.
        } finally {
          setProfileSheetLoading(false);
        }
      })();
    },
    [queryClient, senderDisplayNameByUserId],
  );

  const hideGistMessageForViewer = useCallback(
    (messageId: string) => {
      if (!userId || !conversationId) return;
      const next = hideGroupChatMessageLocally(userId, conversationId, messageId);
      setLocallyHiddenMessageIds(next);
      toast.success('Message removed from your view.');
    },
    [conversationId, userId],
  );

  const submitChatMessageReport = useCallback(
    async (payload: { issueId: string; comment: string }) => {
      const message = reportChatMessage;
      if (!message) return;
      const reason = marketplaceReportReasonFromIssueId(payload.issueId);
      try {
        if (isGistGroupChat) {
          await reportGistGroupChatMessage(message.id, reason, payload.comment);
        } else {
          await reportRequestChatMessage(message.id, reason, payload.comment);
        }
        toast.success('Report submitted.');
        setReportChatMessage(null);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not submit report.');
      }
    },
    [isGistGroupChat, reportChatMessage],
  );

  const confirmBlockGistMember = useCallback(async () => {
    const message = blockGistMemberMessage;
    if (!gistId || !conversationId || !message?.senderId) return;
    setBlockingMember(true);
    try {
      await removeGistChatMember(gistId, message.senderId);
      const next = blockGroupChatMemberLocally(conversationId, message.senderId);
      setBlockedGroupMemberIds(next);
      setBlockGistMemberMessage(null);
      toast.success('Member blocked.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not block member.');
    } finally {
      setBlockingMember(false);
    }
  }, [blockGistMemberMessage, conversationId, gistId]);

  const unblockGistMember = useCallback(
    async (message: RequestMessage) => {
      if (!gistId || !conversationId || !message.senderId) return;
      try {
        await restoreGistChatMember(gistId, message.senderId);
        const next = unblockGroupChatMemberLocally(conversationId, message.senderId);
        setBlockedGroupMemberIds(next);
        setOpenGroupMenuMessageId(null);
        toast.success('Member unblocked.');
        void queryClient.invalidateQueries({
          queryKey: queryKeys.resolvedRequestConversation(conversationId),
        });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not unblock member.');
      }
    },
    [conversationId, gistId, queryClient],
  );

  const requestGistMemberBlockMenu = useCallback(
    (message: RequestMessage) => {
      if (isGistGroupChatBlockedSender(message.senderId, blockedGroupMemberIds)) {
        void unblockGistMember(message);
        return;
      }
      setBlockGistMemberMessage(message);
    },
    [blockedGroupMemberIds, unblockGistMember],
  );

  const refreshGistPinnedState = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.resolvedRequestConversation(conversationId ?? ''),
    });
  }, [conversationId, queryClient]);

  const pinGistMessage = useCallback(
    async (messageId: string) => {
      if (!gistId) return;
      try {
        await setGistChatPinnedMessage(gistId, messageId);
        refreshGistPinnedState();
        toast.success('Message pinned.');
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not pin message.');
      }
    },
    [gistId, refreshGistPinnedState],
  );

  const unpinGistMessage = useCallback(async () => {
    if (!gistId) return;
    try {
      await setGistChatPinnedMessage(gistId, null);
      refreshGistPinnedState();
      toast.success('Message unpinned.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not unpin message.');
    }
  }, [gistId, refreshGistPinnedState]);

  const refreshGistConversationState = useCallback(() => {
    if (!conversationId) return;
    void queryClient.invalidateQueries({
      queryKey: queryKeys.resolvedRequestConversation(conversationId),
    });
    void queryClient.invalidateQueries({ queryKey: queryKeys.conversationInbox });
    void queryClient.invalidateQueries({ queryKey: queryKeys.requestConversation(requestId) });
  }, [conversationId, queryClient, requestId]);

  const mutedConversationIds = useMutedConversationIds();
  const setConversationMuted = useSetConversationMuted();
  const [muteConfirmOpen, setMuteConfirmOpen] = useState(false);

  const [gistChatCloseConfirmOpen, setGistChatCloseConfirmOpen] = useState(false);
  const [gistChatCloseLoading, setGistChatCloseLoading] = useState(false);
  const [gistChatCloseError, setGistChatCloseError] = useState<string | null>(null);
  const [requestChatCloseConfirmOpen, setRequestChatCloseConfirmOpen] = useState(false);
  const [requestChatCloseLoading, setRequestChatCloseLoading] = useState(false);
  const [requestChatReopenLoading, setRequestChatReopenLoading] = useState(false);

  const confirmCloseGistChat = useCallback(async () => {
    if (!gistId) return;
    setGistChatCloseLoading(true);
    setGistChatCloseError(null);
    try {
      await setGistChatAccessMode(gistId, 'closed');
      refreshGistConversationState();
      setGistChatCloseConfirmOpen(false);
      toast.success('Chat closed. Members can read messages but cannot send new ones.');
    } catch (error) {
      setGistChatCloseError(error instanceof Error ? error.message : 'Could not close chat.');
    } finally {
      setGistChatCloseLoading(false);
    }
  }, [gistId, refreshGistConversationState]);

  const reopenGistChatForOwner = useCallback(async () => {
    if (!gistId) return;
    try {
      await reopenGistChat(gistId);
      refreshGistConversationState();
      toast.success('Chat reopened.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not reopen chat.');
    }
  }, [gistId, refreshGistConversationState]);

  const refreshRequestConversationState = useCallback(() => {
    if (!conversationId) return;
    void queryClient.invalidateQueries({
      queryKey: queryKeys.resolvedRequestConversation(conversationId),
    });
    invalidateConversationInboxQueries(queryClient);
    void queryClient.invalidateQueries({ queryKey: queryKeys.requestConversation(requestId) });
  }, [conversationId, queryClient, requestId]);

  const confirmCloseRequestChat = useCallback(async () => {
    if (!conversationId) return;
    setRequestChatCloseLoading(true);
    try {
      await closeRequestConversation(conversationId);
      refreshRequestConversationState();
      setRequestChatCloseConfirmOpen(false);
      toast.success('Chat closed. Members can read messages but cannot send new ones.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not close chat.');
    } finally {
      setRequestChatCloseLoading(false);
    }
  }, [conversationId, refreshRequestConversationState]);

  const reopenRequestChatForOwner = useCallback(async () => {
    if (!conversationId) return;
    setRequestChatReopenLoading(true);
    try {
      await reopenRequestConversation(conversationId);
      refreshRequestConversationState();
      toast.success('Chat reopened.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not reopen chat.');
    } finally {
      setRequestChatReopenLoading(false);
    }
  }, [conversationId, refreshRequestConversationState]);

  const [gistChatLeaveConfirmOpen, setGistChatLeaveConfirmOpen] = useState(false);
  const [gistChatLeaveLoading, setGistChatLeaveLoading] = useState(false);
  const [gistChatLeaveError, setGistChatLeaveError] = useState<string | null>(null);

  const [marketplaceChatHideConfirmOpen, setMarketplaceChatHideConfirmOpen] = useState(false);
  const [marketplaceChatHideLoading, setMarketplaceChatHideLoading] = useState(false);
  const [marketplaceChatHideError, setMarketplaceChatHideError] = useState<string | null>(null);

  const marketplaceChatHideDescription = isRequestChat
    ? 'This removes the chat from your inbox. You can open it again from the request.'
    : 'This removes the chat from your inbox. You can open it again from the project.';

  const confirmHideMarketplaceChat = useCallback(async () => {
    if (!conversationId) return;
    setMarketplaceChatHideLoading(true);
    setMarketplaceChatHideError(null);
    try {
      await hideMessageConversationFromInbox(conversationId);
      invalidateConversationInboxQueries(queryClient);
      setMarketplaceChatHideConfirmOpen(false);
      goBack();
      toast.success('Chat removed from your inbox.');
    } catch (error) {
      setMarketplaceChatHideError(error instanceof Error ? error.message : 'Could not delete chat.');
    } finally {
      setMarketplaceChatHideLoading(false);
    }
  }, [conversationId, goBack, queryClient]);

  const confirmLeaveGistChat = useCallback(async () => {
    if (!gistId) return;
    setGistChatLeaveLoading(true);
    setGistChatLeaveError(null);
    try {
      await leaveGistChat(gistId);
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversationInbox });
      setGistChatLeaveConfirmOpen(false);
      goBack();
      toast.success('Chat removed from your inbox.');
    } catch (error) {
      setGistChatLeaveError(error instanceof Error ? error.message : 'Could not delete chat.');
    } finally {
      setGistChatLeaveLoading(false);
    }
  }, [gistId, goBack, queryClient]);

  const [dismissedPinnedMessageId, setDismissedPinnedMessageId] = useState<string | null>(null);

  useEffect(() => {
    if (!userId || !conversationId) {
      setDismissedPinnedMessageId(null);
      return;
    }
    setDismissedPinnedMessageId(readDismissedPinnedMessageId(userId, conversationId));
  }, [conversationId, userId]);

  const viewerIsGistOwner =
    isGistGroupChat && gistOwnerUserId != null && userId === gistOwnerUserId;

  const pinnedBarVisible =
    pinnedMessage != null && pinnedMessage.id !== dismissedPinnedMessageId;

  const closePinnedBar = useCallback(() => {
    if (!pinnedMessage || !userId || !conversationId) return;
    if (viewerIsGistOwner) {
      void unpinGistMessage();
      return;
    }
    dismissPinnedMessageBar(userId, conversationId, pinnedMessage.id);
    setDismissedPinnedMessageId(pinnedMessage.id);
  }, [conversationId, pinnedMessage, unpinGistMessage, userId, viewerIsGistOwner]);

  const groupChatThreadActions = useMemo((): GroupChatThreadActions | null => {
    if (!usesGroupBubbleLayout || !userId) return null;
    return {
      gistOwnerUserId: isGistGroupChat ? gistOwnerUserId : undefined,
      pinnedMessageId: isGistGroupChat ? conversation.data?.pinnedMessageId : undefined,
      openMenuMessageId: openGroupMenuMessageId,
      onOpenMenuMessageId: setOpenGroupMenuMessageId,
      onOpenSenderProfile: (senderId, hint) => {
        void openSenderProfile(senderId, hint);
      },
      onReply: startReply,
      onCopy: (row) => void copyMessage(row),
      isGistGroupChat,
      isDirectPrivateChat,
      onLocalDelete: isGistGroupChat ? hideGistMessageForViewer : undefined,
      onReportMessage:
        isGistGroupChat || isDirectPrivateChat
          ? (message) => {
              setReportChatMessage(message);
            }
          : undefined,
      onBlockMember: isGistGroupChat ? requestGistMemberBlockMenu : undefined,
      blockedGistMemberIds: isGistGroupChat ? blockedGroupMemberIds : undefined,
      onPin: isGistGroupChat ? (messageId) => void pinGistMessage(messageId) : undefined,
      onUnpin: isGistGroupChat ? () => void unpinGistMessage() : undefined,
      onResendFailedOutbound: (message) => {
        if (!userId || !conversationId) return;
        void resendOutboundTextMessage(queryClient, userId, conversationId, message.id);
      },
      onDeleteFailedOutbound: (message) => {
        if (!userId || !conversationId) return;
        void deleteOutboundTextMessage(queryClient, userId, conversationId, message.id);
      },
    };
  }, [
    conversation.data?.pinnedMessageId,
    blockedGroupMemberIds,
    copyMessage,
    gistOwnerUserId,
    hideGistMessageForViewer,
    isDirectPrivateChat,
    isGistGroupChat,
    usesGroupBubbleLayout,
    openGroupMenuMessageId,
    openSenderProfile,
    pinGistMessage,
    requestGistMemberBlockMenu,
    startReply,
    unpinGistMessage,
    conversationId,
    queryClient,
    userId,
  ]);

  const groupMenuMessage = useMemo(() => {
    if (!openGroupMenuMessageId) return null;
    return rows.find((row) => row.id === openGroupMenuMessageId) ?? null;
  }, [openGroupMenuMessageId, rows]);

  const gistReactionsSheetMessage = useMemo(() => {
    if (!openGistReactionsMessageId) return null;
    return rows.find((row) => row.id === openGistReactionsMessageId) ?? null;
  }, [openGistReactionsMessageId, rows]);

  const groupMenuSheetActions = useMemo(() => {
    if (!groupMenuMessage || !groupChatThreadActions) return null;
    return groupChatMessageMenuActions(groupMenuMessage, userId, groupChatThreadActions);
  }, [groupChatThreadActions, groupMenuMessage, userId]);

  const toggleGistMessageEmojiReaction = useCallback(
    async (messageId: string, emoji: string) => {
      if (!conversationId || !userId) return;
      await queueGistEmojiReactionToggle(queryClient, {
        userId,
        conversationId,
        messageId,
        emoji,
      });
    },
    [conversationId, queryClient, userId],
  );

  const reactToGistMenuMessage = useCallback(
    async (emoji: GroupChatQuickReactionEmoji) => {
      const message = groupMenuMessage;
      if (!message) return;
      await toggleGistMessageEmojiReaction(message.id, emoji);
    },
    [groupMenuMessage, toggleGistMessageEmojiReaction],
  );

  const instantCancelOutgoingAttachmentSend = useCallback(
    (pendingId: string, body: string, pending: ComposerPendingAttachment[]) => {
      if (!conversationId) return;

      attachmentSendCancelledRef.current = true;
      cancelUploadRef.current = true;

      removeMessageFromCache(queryClient, conversationId, pendingId);
      clearOutgoingUploadState(pendingId);
      sendLockRef.current = false;
      setAttachmentSendUiLocked(false);
      attachmentSendDraftRef.current = null;
      clientSendIdRef.current = null;

      composerRef.current?.restoreDraft(body, pending);
      endSmoothFollowToBottom();

      const serverMessageId = reservedServerMessageIdRef.current[pendingId];
      if (serverMessageId) {
        void abortConversationAttachmentMessage(serverMessageId).catch(() => undefined);
      }
    },
    [clearOutgoingUploadState, conversationId, endSmoothFollowToBottom, queryClient],
  );

  const cancelOutgoingAttachmentUpload = useCallback(
    (message: RequestMessage) => {
      if (!conversationId) return;

      const draft = attachmentSendDraftRef.current;
      if (draft?.pendingId === message.id) {
        instantCancelOutgoingAttachmentSend(draft.pendingId, draft.body, draft.pending);
        return;
      }

      try {
        const pending = composerPendingFromOutgoingMessage(message);
        instantCancelOutgoingAttachmentSend(message.id, message.body, pending);
      } catch {
        cancelUploadRef.current = true;
        removeMessageFromCache(queryClient, conversationId, message.id);
        clearOutgoingUploadState(message.id);
        const serverMessageId = reservedServerMessageIdRef.current[message.id];
        if (serverMessageId) {
          void abortConversationAttachmentMessage(serverMessageId).catch(() => undefined);
        }
      }
    },
    [clearOutgoingUploadState, conversationId, instantCancelOutgoingAttachmentSend, queryClient],
  );

  const sendOutgoingAttachments = useCallback(
    async (
      pendingId: string,
      body: string,
      pending: ComposerPendingAttachment[],
      isRetry: boolean,
      replyToMessageId: string | null = null,
    ) => {
      if (!conversationId || !userId) return;

      attachmentSendDraftRef.current = { pendingId, body, pending };
      attachmentSendCancelledRef.current = false;
      setAttachmentSendUiLocked(true);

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
          replyToMessageId,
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
      attachmentSendDraftRef.current = null;
      setAttachmentSendUiLocked(false);
    },
    [clearOutgoingUploadState, conversationId, sendAttachment, setOutgoingAttachmentState, userId],
  );

  const retryOutgoingMessage = useCallback(
    async (message: RequestMessage) => {
      if (!conversationId || sendLockRef.current) return;

      sendLockRef.current = true;
      cancelUploadRef.current = false;

      try {
        const pending = composerPendingFromOutgoingMessage(message);
        await sendOutgoingAttachments(
          message.id,
          message.body,
          pending,
          true,
          message.replyToMessageId ?? null,
        );
        scrollToLatest();
      } catch (error) {
        if (isConversationUploadCancelledError(error) && !attachmentSendCancelledRef.current) {
          cancelOutgoingAttachmentUpload(message);
        }
      } finally {
        if (!attachmentSendCancelledRef.current) {
          sendLockRef.current = false;
        }
        attachmentSendCancelledRef.current = false;
      }
    },
    [cancelOutgoingAttachmentUpload, conversationId, scrollToLatest, sendOutgoingAttachments],
  );

  const executeComposerSend = async (body: string, pending: ComposerPendingAttachment[]) => {
    if (sendLockRef.current) return;
    if (!conversationId || !userId) {
      throw new Error('Conversation is not ready yet. Try again.');
    }

    assertConversationMessageSendable(body, pending.length);
    if (pending.length > 0 && pending.some((item) => !item.prepared)) {
      throw new Error('Attachments are still preparing.');
    }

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
        markStickToBottomSmooth();
        try {
          const replyToMessageId = replyTarget?.messageId ?? null;
          setReplyTarget(null);
          await sendOutgoingAttachments(pendingId, body, pending, false, replyToMessageId);
        } catch (error) {
          endSmoothFollowToBottom();
          throw error;
        }
      }
    } catch (error) {
      if (isConversationUploadCancelledError(error)) {
        if (!attachmentSendCancelledRef.current) {
          const draft = attachmentSendDraftRef.current;
          if (draft?.pendingId === pendingId) {
            instantCancelOutgoingAttachmentSend(draft.pendingId, draft.body, draft.pending);
          }
        }
        return;
      }
      throw error;
    } finally {
      if (!attachmentSendCancelledRef.current) {
        sendLockRef.current = false;
        setAttachmentSendUiLocked(false);
        attachmentSendDraftRef.current = null;
      }
      attachmentSendCancelledRef.current = false;
    }
  };

  const onComposerSend = async (body: string, pending: ComposerPendingAttachment[]) => {
    await withChatSendGate(() => executeComposerSend(body, pending));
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

      await withChatSendGate(async () => {
        if (sendLockRef.current) return;
        sendLockRef.current = true;
        try {
          await sendText.mutateAsync({ body, pendingId });
        } finally {
          sendLockRef.current = false;
        }
      });
    } catch (error) {
      if (requiresProfilePhotoToSend && isChatSendBlockedByProfilePhoto(error)) {
        toast.error(CHAT_PROFILE_PHOTO_REQUIRED_USER_MESSAGE, {
          action: { label: 'Add photo', onClick: openCapture },
        });
        openCapture();
      } else {
        toast.error(error instanceof Error ? error.message : 'Could not share location.');
      }
    } finally {
      setSharingLocation(false);
    }
  }, [
    conversationId,
    sendText,
    sharingLocation,
    userId,
    isChatSendBlockedByProfilePhoto,
    requiresProfilePhotoToSend,
    withChatSendGate,
  ]);

  const composerSending = sendText.isPending || attachmentSendUiLocked;

  if (!id) {
    return (
      <Screen className="px-5 pt-4">
        <InlineError message="Invalid conversation link." />
      </Screen>
    );
  }

  if (conversation.isPending) {
    return (
      <Screen className="relative min-h-0 flex-1 overflow-hidden">
        <ConversationScreenSkeleton />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col pb-[max(0px,env(safe-area-inset-bottom))]">
          <div className="pointer-events-auto flex w-full flex-col bg-gradient-to-t from-canvas from-70% to-transparent pt-4">
            <ConversationComposer onSend={() => {}} sending={false} disabled disabledHint="" />
          </div>
        </div>
      </Screen>
    );
  }
  if (conversation.isError || !conversation.data) {
    const message = conversation.isError
      ? toUserMessage(conversation.error)
      : 'This conversation is not available.';
    return (
      <Screen className="px-5 pt-4">
        <InlineError message={message} onRetry={() => void conversation.refetch()} />
      </Screen>
    );
  }

  const messagingEnabled = conversation.data.messagingEnabled;
  const gistChatClosed =
    isGistGroupChat && conversation.data.chatAccessMode === 'closed';
  const viewerIsRequestOwner = userId === conversation.data.requesterId;
  const muteAction = conversationId
    ? conversationMuteMenuAction({
        muted: mutedConversationIds.has(conversationId),
        chatOpen: conversation.data.chatAccessMode !== 'closed' && !viewerGistChatBlocked,
        onMute: () => setMuteConfirmOpen(true),
        onUnmute: () => setConversationMuted.mutate({ conversationId, muted: false }),
      })
    : null;
  const viewerIsWorker = userId === conversation.data.selectedUserId;
  const requestChatClosed =
    isRequestChat && conversation.data.chatAccessMode === 'closed';
  const withdrawnBannerLabel =
    !messagingEnabled &&
    conversation.data.conversationKind === 'request' &&
    !requestChatClosed
      ? responseWithdrawnChatBannerLabel(
          participationStatus.data ?? null,
          viewerIsWorker,
          conversation.data.counterpartyDisplayName,
        )
      : null;
  const workerRejectionBannerLabel =
    withdrawnBannerLabel
      ? null
      : !messagingEnabled &&
          conversationParticipationApplies(conversation.data.conversationKind) &&
          !requestChatClosed &&
          !viewerGistChatBlocked
        ? workerRejectionChatBannerLabel(participationStatus.data ?? null, viewerIsWorker)
        : null;
  const chatStatusBannerVariant = viewerGistChatBlocked
    ? ('blocked' as const)
    : withdrawnBannerLabel || workerRejectionBannerLabel
      ? ('closed' as const)
      : requestChatClosed && !viewerIsRequestOwner
        ? ('closed' as const)
        : gistChatClosed
          ? ('closed' as const)
          : null;
  const guestGistChatPreview = isGistGroupChat && !userId && !chatStatusBannerVariant;

  const requestJoinGistChatAuth = () => {
    if (!conversationId) return;
    const gistReturn =
      gistId != null && gistId.length > 0 ? `/gist/${gistId}` : returnTo ?? '/home';
    const resumePath = messageThreadHref(conversationId, returnTo ?? gistReturn);
    contextualAuth?.requestAuth({ type: 'navigate', path: resumePath });
  };

  return (
    <Screen
      ref={screenRef}
      style={keyboardFrame ?? undefined}
      className="relative min-h-0 flex-1 overflow-hidden"
    >
      <ConversationHeader
        counterpartyName={conversation.data.counterpartyDisplayName}
        counterpartyAvatarPath={conversation.data.counterpartyAvatarPath}
        requestTitle={conversation.data.requestTitle}
        groupMemberSubtitle={isGistGroupChat ? gistSenderSubtitle : groupMemberSubtitle}
        isGistGroupChat={isGistGroupChat}
        gistFeel={conversation.data.gistFeel}
        onBack={goBack}
        actions={
          isRequestChat ? (
            <RequestChatHeaderMenu
              muteAction={muteAction}
              viewerIsOwner={viewerIsRequestOwner}
              chatAccessMode={conversation.data.chatAccessMode}
              onGoToRequest={() => router.push(`/request/${requestId}`)}
              onRequestCloseChat={() => setRequestChatCloseConfirmOpen(true)}
              onReopenChat={() => void reopenRequestChatForOwner()}
              onRequestDelete={() => setMarketplaceChatHideConfirmOpen(true)}
            />
          ) : isProjectChat ? (
            <ProjectChatHeaderMenu
              muteAction={muteAction}
              onGoToProject={() => router.push(`/project/${requestId}`)}
              onRequestDelete={() => setMarketplaceChatHideConfirmOpen(true)}
            />
          ) : isGistGroupChat && gistId ? (
            viewerIsGistOwner ? (
              <GistChatOwnerHeaderMenu
                muteAction={muteAction}
                onGoToGists={() => router.push(`/gist/${gistId}`)}
                chatAccessMode={conversation.data.chatAccessMode}
                onRequestCloseChat={() => setGistChatCloseConfirmOpen(true)}
                onReopenChat={() => void reopenGistChatForOwner()}
              />
            ) : userId ? (
              <GistChatMemberHeaderMenu
                muteAction={muteAction}
                onGoToGists={() => router.push(`/gist/${gistId}`)}
                onRequestDelete={() => setGistChatLeaveConfirmOpen(true)}
              />
            ) : (
              <GistChatMemberHeaderMenu muteAction={muteAction} onGoToGists={() => router.push(`/gist/${gistId}`)} />
            )
          ) : undefined
        }
      />

      {pinnedBarVisible ? (
        <ConversationPinnedBar
          excerpt={gistQuoteExcerpt(pinnedMessage)}
          onPress={() => void jumpToMessage(pinnedMessage.id)}
          onClose={closePinnedBar}
          closeAccessibilityLabel={
            viewerIsGistOwner ? 'Unpin message for everyone' : 'Dismiss pinned message'
          }
        />
      ) : null}

      <div
        ref={messagesScrollRef}
        onScroll={onMessagesScroll}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain px-4 pt-3"
      >
        {messages.isFetchingNextPage ? (
          <p className="py-2 text-center text-xs text-muted">Loading older messages…</p>
        ) : null}
        {messages.isPending && visibleRows.length === 0 ? <ConversationMessagesSkeleton /> : null}
        {isGistGroupChat && !messages.isPending && visibleRows.length === 0 ? (
          <GistGroupEmptyChat />
        ) : null}
        <div
          ref={messagesContentRef}
          className={cn(
            'flex shrink-0 flex-col gap-2',
            isGistGroupChat && !messages.isPending && visibleRows.length === 0 && 'hidden',
          )}
        >
          {visibleRows.map((message, index) => {
            if (isGistGroupChat && locallyHiddenMessageIds.has(message.id)) return null;
            const blockedSenderMessage =
              isGistGroupChat &&
              isGistGroupChatBlockedSender(message.senderId, blockedGroupMemberIds);
            const isOutgoing = message.senderId === userId;
            const outgoingUploadStates = outgoingUploadByMessageId[message.id];
            const centeredTimeline =
              isProjectGroupAnnouncementMessage(message) ||
              (usesGroupBubbleLayout && isSystemMessage(message));
            return (
            <div
              key={message.id}
              id={`conversation-message-${message.id}`}
              className={cn(
                'flex w-full flex-col',
                centeredTimeline
                  ? 'items-center'
                  : usesGroupBubbleLayout
                    ? 'items-stretch'
                    : isOutgoing
                      ? 'items-end'
                      : 'items-start',
              )}
            >
              {shouldShowChatDaySeparatorChronological(visibleRows, index) ? (
                <ConversationDateSeparator label={formatAgo(message.createdAt)} />
              ) : null}
              <ConversationMessageItem
                message={message}
                isOutgoing={isOutgoing}
                viewerUserId={userId}
                outgoingUploadStateByAttachmentId={outgoingUploadByMessageId[message.id]}
                isProjectGroupChat={usesGroupBubbleLayout}
                directPrivateChat={isDirectPrivateChat}
                senderDisplayNameByUserId={senderDisplayNameByUserId}
                onJumpToMessage={(messageId) => void jumpToMessage(messageId)}
                groupChat={groupChatThreadActions}
                incomingClusterIdentity={
                  usesGroupBubbleLayout ? incomingClusterIdentities[index] : undefined
                }
                gistReactionChips={
                  isGistGroupChat && !blockedSenderMessage
                    ? groupChatMessageReactionChips(message, userId)
                    : undefined
                }
                onGistReactionOpen={
                  isGistGroupChat && !blockedSenderMessage && userId
                    ? () => setOpenGistReactionsMessageId(message.id)
                    : undefined
                }
                blockedSenderMessage={blockedSenderMessage}
                onRetryOutgoing={
                  isOutgoing && outgoingMessageUploadFailed(outgoingUploadStates)
                    ? () => void withChatSendGate(() => retryOutgoingMessage(message))
                    : undefined
                }
                onCancelOutgoing={
                  isOutgoing && outgoingMessageUploadBusy(outgoingUploadStates)
                    ? () => cancelOutgoingAttachmentUpload(message)
                    : undefined
                }
              />
            </div>
            );
          })}
        </div>
        {/* Room for the composer. A real box, not padding: Safari can leave bottom padding out
            of the scrollable area, hiding the last message with nothing to scroll. */}
        <div
          aria-hidden
          className="shrink-0"
          style={{
            height: keyboardFrame
              ? composerInsetPx
              : `calc(${composerInsetPx}px + env(safe-area-inset-bottom, 0px))`,
          }}
        />
      </div>

      <div
        className={cn(
          'pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col',
          // The keyboard already covers the home indicator area.
          keyboardFrame ? 'pb-0' : 'pb-[max(0px,env(safe-area-inset-bottom))]',
        )}
      >
        {chatStatusBannerVariant ? (
          <ConversationChatStatusBanner
            variant={chatStatusBannerVariant}
            label={withdrawnBannerLabel ?? workerRejectionBannerLabel ?? undefined}
            className="pointer-events-auto mx-auto mb-2"
          />
        ) : guestGistChatPreview ? (
          <div
            ref={composerChromeRef}
            className="pointer-events-none flex w-full justify-center bg-gradient-to-t from-canvas from-70% to-transparent px-4 pt-4 pb-2"
          >
            <ConversationChatStatusBanner
              variant="join"
              onPress={requestJoinGistChatAuth}
              className="pointer-events-auto"
            />
          </div>
        ) : (
          <div
            ref={composerChromeRef}
            className="pointer-events-none flex w-full flex-col bg-gradient-to-t from-canvas from-70% to-transparent pt-4"
          >
            {requestChatClosed && viewerIsRequestOwner ? (
              <div className="pointer-events-auto border-t border-border/60 px-4 py-3">
                <Button
                  label="Reopen chat"
                  size="lg"
                  variant="secondary"
                  className="w-full"
                  loading={requestChatReopenLoading}
                  onClick={() => void reopenRequestChatForOwner()}
                />
              </div>
            ) : (
              <div className="pointer-events-auto flex w-full flex-col">
                {messagingEnabled && requiresProfilePhotoToSend && !photoReady ? (
                  <div className="flex flex-col gap-3 px-4 pb-2">
                    <ProfilePhotoCaptureContent
                      variant="chat"
                      compact
                      avatarPath={profile.data?.avatar_path}
                      displayName={profile.data?.display_name}
                      error={captureError}
                    />
                    <Button
                      label={captureButtonLabel}
                      size="lg"
                      variant="secondary"
                      loading={captureBusy}
                      className="!w-auto self-center border border-hairline px-8 shadow-raised"
                      onClick={openCapture}
                    />
                  </div>
                ) : (
                  <ConversationComposer
                    ref={composerRef}
                    onSend={onComposerSend}
                    uploadActive={attachmentSendUiLocked}
                    onCancelUpload={
                      attachmentSendUiLocked
                        ? () => {
                            const draft = attachmentSendDraftRef.current;
                            if (!draft) return;
                            instantCancelOutgoingAttachmentSend(
                              draft.pendingId,
                              draft.body,
                              draft.pending,
                            );
                          }
                        : undefined
                    }
                    onShareCurrentLocation={
                      messagingEnabled && (photoReady || isGistGroupChat)
                        ? onShareCurrentLocation
                        : undefined
                    }
                    sending={composerSending}
                    sharingLocation={sharingLocation}
                    disabled={!messagingEnabled}
                    disabledHint="Messaging is read-only for this conversation."
                    replyTarget={groupChatThreadActions ? replyTarget : null}
                    onClearReply={groupChatThreadActions ? () => setReplyTarget(null) : undefined}
                    profilePhotoRequired={requiresProfilePhotoToSend}
                    onProfilePhotoRequired={requiresProfilePhotoToSend ? openCapture : undefined}
                  />
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <GroupChatMessageActionsSheet
        open={groupMenuMessage !== null}
        menuActions={groupMenuSheetActions}
        showQuickReactions={isGistGroupChat}
        onQuickReact={isGistGroupChat ? (emoji) => void reactToGistMenuMessage(emoji) : undefined}
        onClose={() => setOpenGroupMenuMessageId(null)}
      />

      <GroupChatMessageReactionsSheet
        open={gistReactionsSheetMessage !== null}
        message={gistReactionsSheetMessage}
        viewerUserId={userId}
        displayNameByUserId={senderDisplayNameByUserId}
        avatarPathByUserId={senderAvatarPathByUserId}
        onClose={() => setOpenGistReactionsMessageId(null)}
        onRemoveViewerReaction={(emoji) => {
          const target = gistReactionsSheetMessage;
          if (!target) return;
          void toggleGistMessageEmojiReaction(target.id, emoji);
        }}
        onToggleEmojiReaction={(emoji) => {
          const target = gistReactionsSheetMessage;
          if (!target) return;
          void toggleGistMessageEmojiReaction(target.id, emoji);
        }}
      />

      <ReportIssueModal
        open={reportChatMessage !== null}
        issues={GROUP_CHAT_MESSAGE_REPORT_ISSUES}
        onClose={() => setReportChatMessage(null)}
        onSubmit={(payload) => void submitChatMessageReport(payload)}
      />

      <GroupChatBlockMemberSheet
        open={blockGistMemberMessage !== null}
        memberLabel={
          blockGistMemberMessage?.senderDisplayName?.trim().split(/\s+/)[0] ?? 'this member'
        }
        loading={blockingMember}
        onClose={() => setBlockGistMemberMessage(null)}
        onConfirm={() => void confirmBlockGistMember()}
      />

      <ConversationMuteConfirmSheet
        open={muteConfirmOpen}
        loading={setConversationMuted.isPending}
        onClose={() => setMuteConfirmOpen(false)}
        onConfirm={() => {
          if (!conversationId) return;
          setConversationMuted.mutate(
            { conversationId, muted: true },
            { onSuccess: () => setMuteConfirmOpen(false) },
          );
        }}
      />

      <GistChatCloseConfirmModal
        open={gistChatCloseConfirmOpen}
        loading={gistChatCloseLoading}
        errorMessage={gistChatCloseError}
        onClose={() => {
          if (!gistChatCloseLoading) {
            setGistChatCloseConfirmOpen(false);
            setGistChatCloseError(null);
          }
        }}
        onConfirm={() => void confirmCloseGistChat()}
      />

      <RequestChatCloseConfirmModal
        open={requestChatCloseConfirmOpen}
        loading={requestChatCloseLoading}
        onClose={() => {
          if (!requestChatCloseLoading) {
            setRequestChatCloseConfirmOpen(false);
          }
        }}
        onConfirm={() => void confirmCloseRequestChat()}
      />

      <GistChatLeaveConfirmModal
        open={gistChatLeaveConfirmOpen}
        loading={gistChatLeaveLoading}
        errorMessage={gistChatLeaveError}
        onClose={() => {
          if (!gistChatLeaveLoading) {
            setGistChatLeaveConfirmOpen(false);
            setGistChatLeaveError(null);
          }
        }}
        onConfirm={() => void confirmLeaveGistChat()}
      />

      <MessageConversationHideConfirmModal
        open={marketplaceChatHideConfirmOpen}
        loading={marketplaceChatHideLoading}
        errorMessage={marketplaceChatHideError}
        description={marketplaceChatHideDescription}
        onClose={() => {
          if (!marketplaceChatHideLoading) {
            setMarketplaceChatHideConfirmOpen(false);
            setMarketplaceChatHideError(null);
          }
        }}
        onConfirm={() => void confirmHideMarketplaceChat()}
      />

      <PersonProfileSheet
        open={profilePreview !== null}
        profile={profilePreview}
        loading={profileSheetLoading}
        onClose={() => {
          setProfilePreview(null);
          setProfileSheetLoading(false);
        }}
      />

    </Screen>
  );
}
