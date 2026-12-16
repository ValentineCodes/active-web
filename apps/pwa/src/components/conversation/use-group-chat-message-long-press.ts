'use client';

import { useCallback, useRef, useState, type MouseEvent, type PointerEvent } from 'react';

const LONG_PRESS_MS = 320;
const MOVE_CANCEL_PX = 10;

function scrollableAncestor(node: EventTarget | null): HTMLElement | null {
  let element = node instanceof HTMLElement ? node.parentElement : null;
  while (element) {
    const { overflowY } = window.getComputedStyle(element);
    if (overflowY === 'auto' || overflowY === 'scroll') {
      return element;
    }
    element = element.parentElement;
  }
  return null;
}

export function useGroupChatMessageLongPress(onLongPress: () => void, enabled: boolean) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const originRef = useRef<{ x: number; y: number } | null>(null);
  const removeScrollRef = useRef<(() => void) | null>(null);
  const [pressing, setPressing] = useState(false);

  const cancel = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    originRef.current = null;
    removeScrollRef.current?.();
    removeScrollRef.current = null;
    setPressing(false);
  }, []);

  const startPressWatch = useCallback(
    (target: HTMLElement, clientX: number, clientY: number) => {
      if (!enabled) return;
      cancel();
      originRef.current = { x: clientX, y: clientY };
      const onScroll = () => cancel();
      const scrollRoot = scrollableAncestor(target);
      scrollRoot?.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('scroll', onScroll, { passive: true });
      removeScrollRef.current = () => {
        scrollRoot?.removeEventListener('scroll', onScroll);
        window.removeEventListener('scroll', onScroll);
      };
      timerRef.current = setTimeout(() => {
        cancel();
        onLongPress();
      }, LONG_PRESS_MS);
    },
    [cancel, enabled, onLongPress],
  );

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (!enabled || event.button !== 0) return;
      // iOS Safari: suppress gray press flash / callout when using custom long-press.
      if (event.pointerType === 'touch') {
        event.preventDefault();
      }
      setPressing(true);
      startPressWatch(event.currentTarget, event.clientX, event.clientY);
    },
    [enabled, startPressWatch],
  );

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (!originRef.current) return;
      const dx = event.clientX - originRef.current.x;
      const dy = event.clientY - originRef.current.y;
      if (Math.hypot(dx, dy) > MOVE_CANCEL_PX) cancel();
    },
    [cancel],
  );

  const onPointerUp = useCallback(() => cancel(), [cancel]);
  const onPointerCancel = useCallback(() => cancel(), [cancel]);

  const onContextMenu = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (!enabled) return;
      event.preventDefault();
      cancel();
      onLongPress();
    },
    [cancel, enabled, onLongPress],
  );

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onContextMenu,
    pressing,
  };
}