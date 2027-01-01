'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { NodeViewWrapper, useEditorState, type NodeViewProps } from '@tiptap/react';

import { GistMediaNodeShell, GistMediaSelectedOverlayActions } from '@/components/gist/GistMediaNodeChrome';
import { selectGistMediaNodeWithoutEditorFocus } from '@/features/gist/gist-editor-commands';
import { useOptionalGistMediaActions } from '@/features/gist/gist-media-actions';
import { gistImplicitCoverMediaPos } from '@/features/gist/gist-hero-media';
import { gistLocalMediaPreview } from '@/features/gist/gist-local-media';
import { useRequestAttachmentUrl } from '@/features/requests/request-attachment-url';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { cn } from '@/lib/cn';

export function GistVideoNodeView({ node, selected, getPos, editor }: NodeViewProps) {
  const actions = useOptionalGistMediaActions();
  const editable = editor.isEditable;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const localUri = gistLocalMediaPreview(
    typeof node.attrs.localMediaId === 'string' ? node.attrs.localMediaId : null,
    typeof node.attrs.localPreviewUri === 'string' ? node.attrs.localPreviewUri : null,
  );
  const storagePath =
    typeof node.attrs.storagePath === 'string' ? node.attrs.storagePath : null;
  const posterStoragePath =
    typeof node.attrs.posterPath === 'string' ? node.attrs.posterPath : null;
  const localPoster =
    gistLocalMediaPreview(
      typeof node.attrs.posterLocalMediaId === 'string' ? node.attrs.posterLocalMediaId : null,
      typeof node.attrs.posterUri === 'string' ? node.attrs.posterUri : null,
    ) ?? undefined;
  const videoAttachment = useRequestAttachmentUrl(localUri ? null : storagePath);
  const posterAttachment = useRequestAttachmentUrl(
    localPoster ? null : posterStoragePath,
  );
  const uri = localUri ?? videoAttachment.data ?? null;
  const poster = localPoster ?? posterAttachment.data ?? undefined;
  const videoLoading = Boolean(!localUri && storagePath && videoAttachment.isPending);
  const videoMissing = Boolean(!localUri && storagePath && !videoAttachment.isPending && !uri);
  const pos = typeof getPos === 'function' ? getPos() : null;
  const readOnly = !editable;
  const isCover = node.attrs.isCover === true;
  const implicitCoverPos = useEditorState({
    editor,
    selector: ({ editor: current }) => gistImplicitCoverMediaPos(current.state.doc),
  });
  const isActiveCover =
    isCover ||
    (implicitCoverPos !== null && typeof pos === 'number' && implicitCoverPos === pos);
  const canSetCover =
    !isActiveCover &&
    implicitCoverPos !== pos &&
    typeof pos === 'number' &&
    Boolean(actions);

  const resetPlayback = useCallback(() => {
    setPlaying(false);
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    video.currentTime = 0;
  }, []);

  useEffect(() => {
    if (!editable) return;
    if (!selected) resetPlayback();
  }, [editable, resetPlayback, selected]);

  // iOS only allows play() with sound when called directly from the tap, not from an effect.
  const beginPreviewPlayback = useCallback(() => {
    setPlaying(true);
    void videoRef.current?.play().catch(() => {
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
        {videoLoading ? (
          <div className="flex aspect-video items-center justify-center text-sm text-muted">Loading…</div>
        ) : uri ? (
          <div className="relative bg-surface">
            {poster && !playing && !readOnly ? (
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
              // Without a poster, iOS paints nothing until asked to seek to a first frame.
              src={poster ? uri : `${uri}#t=0.001`}
              poster={poster}
              playsInline
              preload="metadata"
              controls={playing}
              className={cn(
                'max-h-96 w-full object-contain',
                !readOnly && !playing && 'pointer-events-none',
                !playing && poster && !readOnly
                  ? 'absolute inset-0 h-full w-full opacity-0'
                  : '',
              )}
              onBlur={readOnly ? undefined : resetPlayback}
            />
            {uri && !playing && (readOnly || (editable && selected)) ? (
              <button
                type="button"
                aria-label={readOnly ? 'Play video' : 'Preview video'}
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
        ) : videoMissing ? (
          <div className="flex aspect-video items-center justify-center text-sm text-muted">Video unavailable</div>
        ) : (
          <div className="flex aspect-video items-center justify-center text-sm text-muted">Video unavailable</div>
        )}
        {editable && selected && typeof pos === 'number' && actions ? (
          <GistMediaSelectedOverlayActions
            replaceIcon="videocam-outline"
            replaceLabel="Replace video"
            onReplace={() => void actions.onReplaceVideo(pos)}
            onDelete={() => actions.onDeleteMedia(pos)}
            cover={{
              active: isActiveCover,
              onPress: canSetCover ? () => actions.onSetCover(pos) : undefined,
            }}
          />
        ) : null}
      </GistMediaNodeShell>
    </NodeViewWrapper>
  );
}