'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { lightPalette } from '@/design-system/palette';

const NEAR_END_PX = 160;

export function useNearScrollEnd() {
  const [nearEnd, setNearEnd] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);
  const revealedRef = useRef(false);

  const scrollRef = useCallback((node: HTMLDivElement | null) => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    if (!node) {
      revealedRef.current = false;
      setNearEnd(false);
      return;
    }

    const measure = () => {
      if (revealedRef.current) return;
      const remaining = node.scrollHeight - node.scrollTop - node.clientHeight;
      if (remaining > NEAR_END_PX) return;
      revealedRef.current = true;
      setNearEnd(true);
    };

    measure();
    node.addEventListener('scroll', measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    const content = node.firstElementChild;
    if (content instanceof HTMLElement) observer.observe(content);

    cleanupRef.current = () => {
      node.removeEventListener('scroll', measure);
      observer.disconnect();
    };
  }, []);

  useEffect(() => () => cleanupRef.current?.(), []);

  return { nearEnd, scrollRef };
}

export function ScrollEndRespondButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 z-30 flex justify-center px-5"
      style={{
        bottom: 'max(1.25rem, calc(env(safe-area-inset-bottom, 0px) + 0.75rem))',
      }}
    >
      <button
        type="button"
        onClick={onClick}
        className="animate-respond-cta pointer-events-auto min-h-12 rounded-full px-8 text-lg font-semibold active:opacity-90"
        style={{
          backgroundColor: lightPalette.brand,
          backgroundImage: `linear-gradient(180deg, color-mix(in srgb, white 22%, ${lightPalette.brand}) 0%, ${lightPalette.brand} 46%, ${lightPalette.brandStrong} 100%)`,
          color: lightPalette.onBrand,
          boxShadow:
            'inset 0 1px 0 rgb(255 255 255 / 0.35), 0 10px 22px rgb(22 106 61 / 0.38), 0 2px 6px rgb(17 24 18 / 0.18)',
        }}
      >
        {label}
      </button>
    </div>
  );
}
