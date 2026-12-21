'use client';

import { useEffect, useRef, useState } from 'react';

const KEYBOARD_MIN_OVERLAP_PX = 48;
/** Same resting gap as the floating tab bar. */
const CLOSED_BOTTOM_OFFSET = 'max(var(--tab-bar-float-gap), env(safe-area-inset-bottom, 0px))';
const KEYBOARD_GAP_PX = 8;
/** Ignore sub-pixel noise while the keyboard animates. */
const BOTTOM_OFFSET_DEADBAND_PX = 3;

function readFloatingToolbarBottom(): string | number {
  const vv = window.visualViewport;
  if (!vv) return CLOSED_BOTTOM_OFFSET;
  const overlap = window.innerHeight - (vv.offsetTop + vv.height);
  if (overlap < KEYBOARD_MIN_OVERLAP_PX) return CLOSED_BOTTOM_OFFSET;
  return Math.ceil(overlap) + KEYBOARD_GAP_PX;
}

/** Bottom offset for a fixed floating toolbar — derived only from the visual viewport (no footer self-measure). */
export function useGistFloatingToolbarBottomPx(): string | number {
  const [bottomPx, setBottomPx] = useState<string | number>(CLOSED_BOTTOM_OFFSET);
  const lastPublished = useRef<string | number>(CLOSED_BOTTOM_OFFSET);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;

    let raf = 0;
    const publish = () => {
      const next = readFloatingToolbarBottom();
      const prev = lastPublished.current;
      if (typeof next === 'number' && typeof prev === 'number') {
        if (Math.abs(next - prev) < BOTTOM_OFFSET_DEADBAND_PX) return;
      } else if (next === prev) {
        return;
      }
      lastPublished.current = next;
      setBottomPx(next);
    };

    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(publish);
    };

    vv.addEventListener('resize', schedule);
    vv.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    publish();

    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener('resize', schedule);
      vv.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);

  return bottomPx;
}

function gistLayoutViewportBottom(): number {
  const vv = window.visualViewport;
  if (!vv) return window.innerHeight;
  return vv.offsetTop + vv.height;
}

/** Lowest Y (client coords) where the caret may sit — above keyboard and floating pill. */
export function gistScrollVisibleBottom(
  scrollRoot: HTMLElement,
  toolbarEl: HTMLElement | null,
): number {
  const rootRect = scrollRoot.getBoundingClientRect();
  const layoutBottom = Math.min(rootRect.bottom, gistLayoutViewportBottom());
  if (!toolbarEl) return layoutBottom - 16;
  const toolbarRect = toolbarEl.getBoundingClientRect();
  if (toolbarRect.height <= 0) return layoutBottom - 80;
  return Math.min(layoutBottom, toolbarRect.top) - 12;
}