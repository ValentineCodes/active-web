import { useCallback, useEffect, useLayoutEffect, useRef, type UIEvent } from 'react';

/** When rendered message count exceeds this, adopt list virtualization (deferred UI work). */
export const CONVERSATION_MESSAGE_VIRTUALIZATION_THRESHOLD = 200;

const LOAD_OLDER_SCROLL_THRESHOLD_PX = 120;
const STICK_TO_BOTTOM_THRESHOLD_PX = 280;

type OlderMessagesQuery = {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => Promise<unknown>;
};

export function useConversationMessageListScroll(input: {
  conversationId: string | undefined;
  messageCount: number;
  olderMessages: OlderMessagesQuery;
  /** When set, skip auto-anchoring to latest (jump-to-message / pinned flows). */
  scrollTargetMessageId: string | null;
  /** Live measured height of the bottom composer chrome (overlay). */
  composerInsetPx: number;
}) {
  const { conversationId, messageCount, olderMessages, scrollTargetMessageId, composerInsetPx } =
    input;
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const messagesContentRef = useRef<HTMLDivElement>(null);
  const anchoredConversationIdRef = useRef<string | null>(null);
  const olderLoadScrollHeightRef = useRef(0);
  const preservingOlderScrollRef = useRef(false);
  const wasFetchingOlderRef = useRef(false);
  const stickToBottomRef = useRef(true);
  const smoothFollowBottomRef = useRef(false);
  const scrollTargetMessageIdRef = useRef(scrollTargetMessageId);
  scrollTargetMessageIdRef.current = scrollTargetMessageId;
  const pinRafRef = useRef(0);

  useEffect(() => {
    anchoredConversationIdRef.current = null;
    preservingOlderScrollRef.current = false;
    wasFetchingOlderRef.current = false;
    stickToBottomRef.current = true;
    smoothFollowBottomRef.current = false;
  }, [conversationId]);

  // A jump to one message must not be pulled back down to the latest.
  useEffect(() => {
    if (!scrollTargetMessageId) return;
    stickToBottomRef.current = false;
    anchoredConversationIdRef.current = conversationId ?? null;
  }, [conversationId, scrollTargetMessageId]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior) => {
    const el = messagesScrollRef.current;
    if (!el || scrollTargetMessageIdRef.current) return;
    if (!stickToBottomRef.current) return;
    if (preservingOlderScrollRef.current) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  const schedulePinToBottom = useCallback(() => {
    if (pinRafRef.current) cancelAnimationFrame(pinRafRef.current);
    pinRafRef.current = requestAnimationFrame(() => {
      pinRafRef.current = 0;
      const behavior = smoothFollowBottomRef.current ? 'smooth' : 'auto';
      scrollToBottom(behavior);
    });
  }, [scrollToBottom]);

  const scrollToLatest = useCallback(
    (behavior: ScrollBehavior = 'smooth') => {
      scrollToBottom(behavior);
    },
    [scrollToBottom],
  );

  const markStickToBottom = useCallback(() => {
    stickToBottomRef.current = true;
    schedulePinToBottom();
  }, [schedulePinToBottom]);

  /** Outgoing attachment send: smooth scroll while list height / composer inset changes. */
  const markStickToBottomSmooth = useCallback(() => {
    stickToBottomRef.current = true;
    smoothFollowBottomRef.current = true;
    schedulePinToBottom();
    requestAnimationFrame(() => {
      schedulePinToBottom();
    });
  }, [schedulePinToBottom]);

  const endSmoothFollowToBottom = useCallback(() => {
    smoothFollowBottomRef.current = false;
  }, []);

  useLayoutEffect(() => {
    if (!conversationId || messageCount === 0 || scrollTargetMessageId) return;
    if (anchoredConversationIdRef.current === conversationId) return;
    scrollToBottom('auto');
    anchoredConversationIdRef.current = conversationId;
  }, [conversationId, composerInsetPx, messageCount, scrollTargetMessageId, scrollToBottom]);

  useLayoutEffect(() => {
    if (!conversationId || messageCount === 0 || scrollTargetMessageId) return;
    if (!stickToBottomRef.current) return;
    schedulePinToBottom();
  }, [composerInsetPx, conversationId, messageCount, schedulePinToBottom, scrollTargetMessageId]);

  useLayoutEffect(() => {
    const fetching = olderMessages.isFetchingNextPage;
    if (wasFetchingOlderRef.current && !fetching && preservingOlderScrollRef.current) {
      const el = messagesScrollRef.current;
      if (el) {
        const delta = el.scrollHeight - olderLoadScrollHeightRef.current;
        if (delta > 0) {
          el.scrollTop += delta;
        }
      }
      preservingOlderScrollRef.current = false;
    }
    wasFetchingOlderRef.current = fetching;
  }, [olderMessages.isFetchingNextPage, messageCount]);

  useEffect(() => {
    const content = messagesContentRef.current;
    if (!content) return;

    const observer = new ResizeObserver(() => {
      if (!stickToBottomRef.current) return;
      schedulePinToBottom();
    });
    observer.observe(content);
    // The list itself shrinks when the keyboard opens; stay on the latest message.
    if (messagesScrollRef.current) observer.observe(messagesScrollRef.current);
    return () => {
      observer.disconnect();
    };
  }, [conversationId, schedulePinToBottom]);

  useEffect(() => {
    return () => {
      if (pinRafRef.current) cancelAnimationFrame(pinRafRef.current);
    };
  }, []);

  const onMessagesScroll = useCallback(
    (event: UIEvent<HTMLDivElement>) => {
      const el = event.currentTarget;
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      stickToBottomRef.current = distanceFromBottom <= STICK_TO_BOTTOM_THRESHOLD_PX;
      if (smoothFollowBottomRef.current && distanceFromBottom <= 2) {
        smoothFollowBottomRef.current = false;
      }

      const { hasNextPage, isFetchingNextPage, fetchNextPage } = olderMessages;
      if (!hasNextPage || isFetchingNextPage) return;
      if (el.scrollTop > LOAD_OLDER_SCROLL_THRESHOLD_PX) return;
      preservingOlderScrollRef.current = true;
      olderLoadScrollHeightRef.current = el.scrollHeight;
      void fetchNextPage();
    },
    [olderMessages],
  );

  return {
    messagesScrollRef,
    messagesContentRef,
    onMessagesScroll,
    scrollToLatest,
    markStickToBottom,
    markStickToBottomSmooth,
    endSmoothFollowToBottom,
  };
}
