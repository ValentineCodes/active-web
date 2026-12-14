'use client';

import { type ReactNode, type RefObject, useRef } from 'react';

import { cn } from '@/lib/cn';
import {
  KEYBOARD_FOOTER_GAP_PX,
  KEYBOARD_STICKY_ROOT_ATTR,
  useVisualViewportKeyboardInset,
} from '@/lib/use-visual-viewport-keyboard-inset';

/** Scrollable body + footer pinned {@link KEYBOARD_FOOTER_GAP_PX}px above the software keyboard. */
export function KeyboardStickyFooter({
  children,
  footer,
  className,
  scrollRef,
  scrollClassName,
  padForKeyboard = true,
}: {
  children: ReactNode;
  footer: ReactNode;
  className?: string;
  scrollRef?: RefObject<HTMLDivElement | null>;
  /** Extra classes on the scroll container (e.g. flex column for fill-height composers). */
  scrollClassName?: string;
  /** When false, skip root padding for keyboard (use a fixed in-screen toolbar instead). */
  padForKeyboard?: boolean;
}) {
  const footerRef = useRef<HTMLDivElement>(null);
  const keyboardInsetMeasured = useVisualViewportKeyboardInset(footerRef);
  const keyboardInset = padForKeyboard ? keyboardInsetMeasured : 0;
  const keyboardOpen = keyboardInset > 0;

  return (
    <div
      {...{ [KEYBOARD_STICKY_ROOT_ATTR]: '' }}
      className={cn('flex min-h-[100dvh] flex-col bg-canvas', className)}
      style={keyboardOpen ? { paddingBottom: keyboardInset } : undefined}
    >
      <div
        ref={scrollRef}
        className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain', scrollClassName)}
      >
        {children}
      </div>
      <div
        ref={footerRef}
        className={cn(
          'shrink-0 bg-canvas',
          keyboardOpen ? 'pb-0' : 'pb-[max(0px,env(safe-area-inset-bottom))]',
        )}
      >
        {footer}
      </div>
    </div>
  );
}