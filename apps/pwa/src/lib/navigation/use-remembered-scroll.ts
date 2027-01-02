'use client';

import { useCallback, useEffect, useRef } from 'react';

import { readScrollOffset, writeScrollOffset } from '@/lib/navigation/scroll-offset-store';

/** How long to wait for the page to grow tall enough to return to the old position. */
const RESTORE_TIMEOUT_MS = 3000;

/**
 * Keeps a scroll container's position across navigation. Returns a callback ref, so it
 * works when the container only appears once the page has loaded.
 */
export function useRememberedScroll(storageKey: string) {
  const cleanupRef = useRef<(() => void) | null>(null);

  const ref = useCallback(
    (node: HTMLElement | null) => {
      cleanupRef.current?.();
      cleanupRef.current = null;
      if (!node) return;

      const target = readScrollOffset(storageKey);
      const startedAt = performance.now();
      let restoring = target > 0;
      let frame = 0;

      const restore = () => {
        if (!restoring) return;
        node.scrollTop = target;
        const reached = Math.abs(node.scrollTop - target) <= 1;
        if (reached || performance.now() - startedAt > RESTORE_TIMEOUT_MS) {
          restoring = false;
          return;
        }
        frame = requestAnimationFrame(restore);
      };
      // The reader taking over always wins.
      const stopRestoring = () => {
        restoring = false;
      };
      const persist = () => {
        if (!restoring) writeScrollOffset(storageKey, node.scrollTop);
      };

      node.addEventListener('scroll', persist, { passive: true });
      node.addEventListener('wheel', stopRestoring, { passive: true });
      node.addEventListener('pointerdown', stopRestoring, { passive: true });
      if (restoring) frame = requestAnimationFrame(restore);

      cleanupRef.current = () => {
        cancelAnimationFrame(frame);
        node.removeEventListener('scroll', persist);
        node.removeEventListener('wheel', stopRestoring);
        node.removeEventListener('pointerdown', stopRestoring);
      };
    },
    [storageKey],
  );

  useEffect(() => () => cleanupRef.current?.(), []);

  return ref;
}
