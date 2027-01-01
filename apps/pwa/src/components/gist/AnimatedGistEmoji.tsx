'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { GistPostFeel } from '@/features/gist/gist-post-feel';

/**
 * Noto Animated Emoji by Google, CC BY 4.0. TODO: credit Google in the app before release.
 * Each file and the player are separate chunks, fetched only once an emoji is on screen.
 */
const ANIMATIONS: Record<GistPostFeel, () => Promise<{ default: object }>> = {
  info: () => import('@/assets/noto-emoji/info.json'),
  angry: () => import('@/assets/noto-emoji/angry.json'),
  laugh: () => import('@/assets/noto-emoji/laugh.json'),
  love: () => import('@/assets/noto-emoji/love.json'),
  wow: () => import('@/assets/noto-emoji/wow.json'),
  happy: () => import('@/assets/noto-emoji/happy.json'),
  celebrate: () => import('@/assets/noto-emoji/celebrate.json'),
  thinking: () => import('@/assets/noto-emoji/thinking.json'),
  sad: () => import('@/assets/noto-emoji/sad.json'),
  crying: () => import('@/assets/noto-emoji/crying.json'),
  scared: () => import('@/assets/noto-emoji/scared.json'),
};

export function AnimatedGistEmoji({
  feel,
  size,
  fallback,
}: {
  feel: GistPostFeel;
  size: number;
  /** Shown until the animation is ready, and kept if it cannot load. */
  fallback: ReactNode;
}) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const playerRef = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    const container = playerRef.current;
    if (!host || !container || typeof IntersectionObserver === 'undefined') return;

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let animation: { play: () => void; pause: () => void; destroy: () => void } | null = null;
    let loading = false;
    let visible = false;
    let disposed = false;

    const load = async () => {
      loading = true;
      try {
        const [{ default: lottie }, { default: data }] = await Promise.all([
          import('lottie-web/build/player/lottie_light'),
          ANIMATIONS[feel](),
        ]);
        if (disposed) return;
        animation = lottie.loadAnimation({
          container,
          renderer: 'svg',
          loop: true,
          autoplay: visible && !still,
          // The player mutates what it is given.
          animationData: structuredClone(data),
        });
        setReady(true);
      } catch {
        loading = false;
      }
    };

    const observer = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      if (visible && !loading) void load();
      else if (visible && !still) animation?.play();
      else animation?.pause();
    });
    observer.observe(host);

    return () => {
      disposed = true;
      observer.disconnect();
      animation?.destroy();
      setReady(false);
    };
  }, [feel]);

  return (
    <span
      ref={hostRef}
      aria-hidden
      className="relative inline-flex shrink-0 items-center justify-center leading-none"
      style={{ width: size, height: size }}
    >
      {ready ? null : fallback}
      <span ref={playerRef} className="absolute inset-0" />
    </span>
  );
}
