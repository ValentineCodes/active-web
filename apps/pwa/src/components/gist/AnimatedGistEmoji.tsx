'use client';

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';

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

/** How many times an emoji plays each time it is mounted, before it comes to rest. */
const OPENING_PLAYS = 1;

export function AnimatedGistEmoji({
  feel,
  size,
  fallback,
  loop = false,
}: {
  feel: GistPostFeel;
  size: number;
  /** Shown until the animation is ready, and kept if it cannot load. */
  fallback: ReactNode;
  /** Never come to rest. Otherwise it plays once on mount, then once more for each tap. */
  loop?: boolean;
}) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const playerRef = useRef<HTMLSpanElement>(null);
  const replayRef = useRef<(() => void) | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    const container = playerRef.current;
    if (!host || !container || typeof IntersectionObserver === 'undefined') return;

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let animation: {
      play: () => void;
      pause: () => void;
      destroy: () => void;
      goToAndPlay: (frame: number, isFrame?: boolean) => void;
      goToAndStop: (frame: number, isFrame?: boolean) => void;
      addEventListener: (name: 'complete', callback: () => void) => unknown;
    } | null = null;
    // Reduced motion: nothing plays unless the reader taps.
    let playsLeft = still ? 0 : OPENING_PLAYS;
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
          loop,
          autoplay: visible && playsLeft > 0,
          // The player mutates what it is given.
          animationData: structuredClone(data),
        });
        if (!loop) {
          animation.addEventListener('complete', () => {
            playsLeft -= 1;
            if (playsLeft > 0) animation?.goToAndPlay(0, true);
            else animation?.goToAndStop(0, true);
          });
          replayRef.current = () => {
            playsLeft = 1;
            animation?.goToAndPlay(0, true);
          };
        }
        setReady(true);
      } catch {
        loading = false;
      }
    };

    const observer = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      if (visible && !loading) void load();
      else if (visible && playsLeft > 0) animation?.play();
      else animation?.pause();
    });
    observer.observe(host);

    return () => {
      disposed = true;
      replayRef.current = null;
      observer.disconnect();
      animation?.destroy();
      setReady(false);
    };
  }, [feel, loop]);

  // A tap on a resting emoji replays it, without also opening the card around it.
  const replay = (event: MouseEvent) => {
    if (!replayRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    replayRef.current();
  };

  return (
    <span
      ref={hostRef}
      aria-hidden
      onClick={loop ? undefined : replay}
      className="relative inline-flex shrink-0 items-center justify-center leading-none"
      style={{ width: size, height: size }}
    >
      {ready ? null : fallback}
      <span ref={playerRef} className="absolute inset-0" />
    </span>
  );
}
