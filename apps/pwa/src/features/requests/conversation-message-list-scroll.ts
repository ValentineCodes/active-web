import { useCallback, useEffect, useLayoutEffect, useRef, type UIEvent } from 'react';

/** When rendered message count exceeds this, adopt list virtualization (deferred UI work). */
export const CONVERSATION_MESSAGE_VIRTUALIZATION_THRESHOLD = 200;

const LOAD_OLDER_SCROLL_THRESHOLD_PX = 120;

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
}) {
  const { conversationId, messageCount, olderMessages, scrollTargetMessageId } = input;
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const anchoredConversationIdRef = useRef<string | null>(null);
  const olderLoadScrollHeightRef = useRef(0);
  const preservingOlderScrollRef = useRef(false);
  const wasFetchingOlderRef = useRef(false);

  useEffect(() => {
    anchoredConversationIdRef.current = null;
    preservingOlderScrollRef.current = false;
    wasFetchingOlderRef.current = false;
  }, [conversationId]);

  const scrollToLatest = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = messagesScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  useLayoutEffect(() => {
    if (!conversationId || messageCount === 0 || scrollTargetMessageId) return;
    if (anchoredConversationIdRef.current === conversationId) return;
    const el = messagesScrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    anchoredConversationIdRef.current = conversationId;
  }, [conversationId, messageCount, scrollTargetMessageId]);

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

  const onMessagesScroll = useCallback(
    (event: UIEvent<HTMLDivElement>) => {
      const { hasNextPage, isFetchingNextPage, fetchNextPage } = olderMessages;
      if (!hasNextPage || isFetchingNextPage) return;
      const el = event.currentTarget;
      if (el.scrollTop > LOAD_OLDER_SCROLL_THRESHOLD_PX) return;
      preservingOlderScrollRef.current = true;
      olderLoadScrollHeightRef.current = el.scrollHeight;
      void fetchNextPage();
    },
    [olderMessages],
  );

  return { messagesScrollRef, onMessagesScroll, scrollToLatest };
}