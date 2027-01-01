'use client';

import { useState } from 'react';

import { MediaViewer } from '@/components/media/MediaViewer';
import { RequestAttachmentSection } from '@/components/request-flow/RequestAttachmentSection';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { useRequestAttachmentUrl } from '@/features/requests/request-attachment-url';
import { videoFirstFrameSrc } from '@/lib/video-first-frame';

type Props = {
  attachmentPath?: string | null;
  videoPath?: string | null;
  videoPosterPath?: string | null;
};

export function RequestPostMediaSection({ attachmentPath, videoPath, videoPosterPath }: Props) {
  const posterUrl = useRequestAttachmentUrl(videoPosterPath);
  const videoUrl = useRequestAttachmentUrl(videoPath);
  const [videoViewerOpen, setVideoViewerOpen] = useState(false);

  const resolvedPoster = posterUrl.data ?? null;
  const resolvedVideo = videoUrl.data ?? null;
  const mediaPending = Boolean(videoPath) && (videoUrl.isPending || (Boolean(videoPosterPath) && posterUrl.isPending));
  const canOpenViewer = Boolean(videoPath && resolvedVideo);
  const showPlayAffordance = Boolean(resolvedPoster || resolvedVideo);

  return (
    <>
      <RequestAttachmentSection attachmentPath={attachmentPath} />
      {videoPath ? (
        <>
          <button
            type="button"
            aria-label="Play request video"
            disabled={mediaPending || !canOpenViewer}
            onClick={() => setVideoViewerOpen(true)}
            className="relative flex w-full shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-surface active:opacity-95 disabled:active:opacity-100"
            style={{ aspectRatio: '4 / 3' }}
          >
            {resolvedPoster ? (
              <img src={resolvedPoster} alt="" className="h-full w-full object-cover" />
            ) : resolvedVideo ? (
              <video
                src={videoFirstFrameSrc(resolvedVideo)}
                className="h-full w-full object-cover"
                muted
                playsInline
                preload="metadata"
              />
            ) : mediaPending ? (
              <span className="text-sm text-muted">Loading preview…</span>
            ) : (
              <span className="text-sm text-muted">Could not load video preview.</span>
            )}
            {showPlayAffordance ? (
              <span className="absolute flex h-14 w-14 items-center justify-center rounded-full bg-black/50">
                <IonIcon icon={ionIcons['play']} size={28} color="#ffffff" />
              </span>
            ) : null}
          </button>
          {videoViewerOpen && resolvedVideo ? (
            <MediaViewer
              items={[
                {
                  path: videoPath,
                  kind: 'video',
                  storage: 'request',
                  accessibilityLabel: 'Request video',
                },
              ]}
              initialIndex={0}
              onClose={() => setVideoViewerOpen(false)}
            />
          ) : null}
        </>
      ) : null}
    </>
  );
}