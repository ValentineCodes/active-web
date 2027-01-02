'use client';

import { type CSSProperties, useEffect, useState } from 'react';

import { preventIosFocusScroll } from '@/lib/prevent-ios-focus-scroll';

/** Smaller changes are browser toolbars, not the keyboard. */
const KEYBOARD_MIN_HEIGHT_PX = 120;
/** Sliver of overlay left above a sheet that fills the visible area. */
const TOP_GAP_PX = 8;

/**
 * Sits a bottom sheet on top of the software keyboard. Returns `null` while the
 * keyboard is closed, leaving the sheet's own bottom anchoring in charge.
 */
export function useKeyboardSheetFrame(sheet: HTMLElement | null): CSSProperties | null {
  const [frame, setFrame] = useState<{ top: number; maxHeight: number } | null>(null);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || !sheet) return;
    // iOS shrinks `innerHeight` with the keyboard, so compare against the tallest seen.
    let fullHeight = 0;

    const update = () => {
      fullHeight = Math.max(fullHeight, window.innerHeight, document.documentElement.clientHeight);
      if (fullHeight - viewport.height < KEYBOARD_MIN_HEIGHT_PX) {
        setFrame(null);
        return;
      }
      const maxHeight = viewport.height - TOP_GAP_PX;
      // Apply the limit first so the height read below already respects it.
      sheet.style.maxHeight = `${maxHeight}px`;
      const top = viewport.offsetTop + viewport.height - sheet.offsetHeight;
      setFrame((current) =>
        current && current.top === top && current.maxHeight === maxHeight
          ? current
          : { top, maxHeight },
      );
    };

    const releaseFocusScroll = preventIosFocusScroll(() => sheet);
    const resized = new ResizeObserver(update);
    resized.observe(sheet);
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      releaseFocusScroll();
      resized.disconnect();
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      setFrame(null);
    };
  }, [sheet]);

  return frame ? { top: frame.top, bottom: 'auto', maxHeight: frame.maxHeight } : null;
}
