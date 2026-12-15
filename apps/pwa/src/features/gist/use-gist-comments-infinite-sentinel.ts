'use client';

import { useEffect, useRef, type RefObject } from 'react';

export function useGistCommentsInfiniteSentinel(
  scrollRootRef: RefObject<HTMLDivElement | null>,
  options: {
    enabled: boolean;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    fetchNextPage: () => Promise<unknown>;
  },
) {
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!options.enabled) return;
    const root = scrollRootRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (
          entry?.isIntersecting &&
          options.hasNextPage &&
          !options.isFetchingNextPage
        ) {
          void options.fetchNextPage();
        }
      },
      { root, rootMargin: '240px 0px', threshold: 0 },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    options.enabled,
    options.fetchNextPage,
    options.hasNextPage,
    options.isFetchingNextPage,
    scrollRootRef,
  ]);

  return sentinelRef;
}