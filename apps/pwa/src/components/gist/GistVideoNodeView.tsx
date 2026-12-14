'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';

import {
  GistMediaNodeShell,
  GistMediaSelectedOverlayActions,
} from '@/components/gist/GistMediaNodeChrome';
import { selectGistMediaNodeWithoutEditorFocus } from '@/features/gist/gist-editor-commands';
import { useGistMediaActions } from '@/features/gist/gist-media-actions';
import { gistLocalMediaPreview } from '@/features/gist/gist-local-media';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { cn } from '@/lib/cn';

export function GistVideoNodeView({ node, selected, getPos, editor }: NodeViewProps) {
  const actions = useGistMediaActions();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const uri = gistLocalMediaPreview(
    typeof node.attrs.localMediaId === 'string' ? node.attrs.localMediaId : null,
    typeof node.attrs.localPreviewUri === 'string' ? node.attrs.localPreviewUri : null,
  );
  const poster =
    gistLocalMediaPreview(
      typeof node.attrs.posterLocalMediaId === 'string' ? node.attrs.posterLocalMediaId : null,
      typeof node.attrs.posterUri === 'string' ? node.attrs.posterUri : null,
    ) ?? undefined;
  const pos = typeof getPos === 'function' ? getPos() : null;

  const resetPlayback = useCallback(() => {
    setPlaying(false);
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    video.currentTime = 0;
  }, []);

  useEffect(() => {
    if (!selected) resetPlayback();
  }, [resetPlayback, selected]);

  const beginPreviewPlayback = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setPlaying(true);
    void video.play().catch(() => {
      setPlaying(false);
    });
  }, []);

  return (
    <NodeViewWrapper as="div" className="gist-media-node" contentEditable={false}>
      <GistMediaNodeShell
        selected={selected}
        data-gist-media=""
        onSelect={() => {
          if (typeof pos !== 'number') return;
          selectGistMediaNodeWithoutEditorFocus(editor, pos);
        }}
      >
        {uri ? (
          <div className="relative bg-surface">
            {poster && !playing ? (
              <img
                src={poster}
                alt=""
                className="pointer-events-none max-h-96 w-full object-contain"
                draggable={false}
              />
            ) : null}
            <video
              ref={videoRef}
              key={uri}
              src={uri}
              poster={poster}
              playsInline
              preload="metadata"
              controls={playing}
              className={cn(
                'max-h-96 w-full object-contain',
                !playing && 'pointer-events-none',
                !playing && poster ? 'absolute inset-0 h-full w-full opacity-0' : '',
              )}
              onBlur={resetPlayback}
            />
            {selected && !playing ? (
              <button
                type="button"
                aria-label="Preview video"
                className="absolute inset-0 z-[1] flex items-center justify-center active:opacity-95"
                onMouseDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  beginPreviewPlayback();
                }}
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/45">
                  <IonIcon icon={ionIcons.play} size={26} color="#ffffff" />
                </span>
              </button>
            ) : null}
          </div>
        ) : (
          <div className="flex aspect-video items-center justify-center text-sm text-muted">Video unavailable</div>
        )}
        {selected && typeof pos === 'number' ? (
          <GistMediaSelectedOverlayActions
            replaceIcon="videocam-outline"
            replaceLabel="Replace video"
            onReplace={() => void actions.onReplaceVideo(pos)}
            onDelete={() => actions.onDeleteMedia(pos)}
          />
        ) : null}
      </GistMediaNodeShell>
    </NodeViewWrapper>
  );
}