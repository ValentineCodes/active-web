'use client';

import { useEffect, useRef, useState } from 'react';

import { homeFeedChromeTransitionClass } from '@/components/home/HomeFeedChromeContext';
import { useRequestAttachmentUrl } from '@/features/requests/request-attachment-url';
import { cn } from '@/lib/cn';

type PostcardRowMuteLayout = {
  actionTop: number;
  actionRight: number;
  transitionClass: string;
};

type Props = {
  videoPath: string;
  posterPath?: string | null;
  durationMs?: number | null;
  isActive: boolean;
  postcardRowMute?: PostcardRowMuteLayout;
};

function SpeakerUnmutedIcon() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M11 5 6 9H3v6h3l5 4V5z"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <path
        d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
      />
    </svg>
  );
}

function SpeakerMutedIcon() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M11 5 6 9H3v6h3l5 4V5z"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <path
        d="m23 9-6 6M17 9l6 6"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
      />
    </svg>
  );
}

export function HomeFeedVideoBackground({
  videoPath,
  posterPath,
  durationMs,
  isActive,
  postcardRowMute,
}: Props) {
  const videoUrl = useRequestAttachmentUrl(videoPath);
  const posterUrl = useRequestAttachmentUrl(posterPath);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);

  const resolvedVideo = videoUrl.data ?? null;
  const resolvedPoster = posterUrl.data ?? null;

  useEffect(() => {
    const node = videoRef.current;
    if (!node || !resolvedVideo) return;
    if (isActive) {
      void node.play().catch(() => undefined);
    } else {
      node.pause();
      node.currentTime = 0;
    }
  }, [isActive, resolvedVideo]);

  if (!resolvedVideo && videoUrl.isPending) {
    return (
      <div
        className="absolute inset-0 bg-black"
        style={resolvedPoster ? { backgroundImage: `url(${resolvedPoster})`, backgroundSize: 'cover' } : undefined}
        aria-busy
      />
    );
  }

  if (!resolvedVideo) {
    return resolvedPoster ? (
      <img src={resolvedPoster} alt="" className="absolute inset-0 h-full w-full object-cover" />
    ) : (
      <div className="absolute inset-0 bg-black" />
    );
  }

  return (
    <>
      <video
        ref={videoRef}
        src={resolvedVideo}
        poster={resolvedPoster ?? undefined}
        className="absolute inset-0 h-full w-full object-cover"
        playsInline
        muted={muted}
        loop
        preload="metadata"
      />
      <button
        type="button"
        aria-label={muted ? 'Unmute video' : 'Mute video'}
        onClick={(event) => {
          event.stopPropagation();
          setMuted((value) => !value);
        }}
        className={cn(
          'absolute z-[4] flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white active:opacity-90',
          postcardRowMute?.transitionClass ?? homeFeedChromeTransitionClass,
          !postcardRowMute && 'right-16 top-5',
        )}
        style={
          postcardRowMute
            ? { top: postcardRowMute.actionTop, right: postcardRowMute.actionRight }
            : undefined
        }
      >
        {muted ? <SpeakerMutedIcon /> : <SpeakerUnmutedIcon />}
      </button>
    </>
  );
}