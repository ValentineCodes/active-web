'use client';

import { type CSSProperties, type RefObject, useEffect, useState } from 'react';

import { preventIosFocusScroll } from '@/lib/prevent-ios-focus-scroll';

/** Smaller changes are browser toolbars, not the keyboard. */
const KEYBOARD_MIN_HEIGHT_PX = 120;

/**
 * Fits a full-screen view into the area above the software keyboard.
 *
 * Without this, mobile browsers (iOS above all) slide the whole page up to reveal a
 * focused input, taking the header off screen. While the keyboard is open the view is
 * pinned to the visible viewport, so its header stays put and only its bottom lifts.
 * Returns `null` while the keyboard is closed.
 */
export function useKeyboardViewportFrame(
  ref: RefObject<HTMLElement | null>,
): CSSProperties | null {
  const [frame, setFrame] = useState<{ top: number; height: number } | null>(null);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    // Where the view starts when nothing is covering it (below any top inset).
    let restingTop = 0;
    // iOS shrinks `innerHeight` along with the visual viewport, so compare against
    // the tallest height seen at this width instead.
    let width = window.innerWidth;
    let fullHeight = 0;

    const update = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        fullHeight = 0;
      }
      fullHeight = Math.max(fullHeight, window.innerHeight, document.documentElement.clientHeight);
      const open = fullHeight - viewport.height >= KEYBOARD_MIN_HEIGHT_PX;
      if (!open) {
        // Measure the parent: the view itself is still pinned at the moment the keyboard
        // closes, and its position would then carry over to the next opening.
        const rect = ref.current?.parentElement?.getBoundingClientRect();
        if (rect) restingTop = rect.top + window.scrollY;
        setFrame(null);
        return;
      }
      const top = viewport.offsetTop + restingTop;
      const height = viewport.height - restingTop;
      setFrame((current) =>
        current && current.top === top && current.height === height ? current : { top, height },
      );
    };

    const releaseFocusScroll = preventIosFocusScroll(() => ref.current);
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      releaseFocusScroll();
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, [ref]);

  return frame
    ? { position: 'fixed', left: 0, right: 0, top: frame.top, height: frame.height, zIndex: 30 }
    : null;
}
