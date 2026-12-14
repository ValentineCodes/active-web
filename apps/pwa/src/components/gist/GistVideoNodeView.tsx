'use client';

import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';

import { useGistMediaActions } from '@/features/gist/gist-media-actions';
import { gistLocalMediaPreview } from '@/features/gist/gist-local-media';
import { IconButton } from '@/components/ui/IconButton';
import { cn } from '@/lib/cn';

export function GistVideoNodeView({ node, selected, getPos, editor }: NodeViewProps) {
  const actions = useGistMediaActions();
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

  return (
    <NodeViewWrapper as="div" className="gist-media-node" contentEditable={false}>
      <div
        role="button"
        tabIndex={-1}
        data-gist-media=""
        onClick={(event) => {
          event.stopPropagation();
          if (typeof pos !== 'number') return;
          editor.chain().focus().setNodeSelection(pos).run();
        }}
        className={cn('overflow-hidden rounded-2xl bg-surface', selected ? 'ring-2 ring-active' : '')}
      >
        {uri ? (
          <video
            key={uri}
            src={uri}
            poster={poster}
            controls
            playsInline
            preload="metadata"
            className="max-h-96 w-full"
            onClick={(event) => event.stopPropagation()}
          />
        ) : (
          <div className="flex aspect-video items-center justify-center text-sm text-muted">Video unavailable</div>
        )}
        {selected && typeof pos === 'number' ? (
          <div className="flex flex-row justify-end gap-1 border-t border-hairline px-2 py-1">
            <IconButton
              icon="videocam-outline"
              accessibilityLabel="Replace video"
              variant="ghost"
              size={36}
              onClick={() => void actions.onReplaceVideo(pos)}
            />
            <IconButton
              icon="close-circle-outline"
              accessibilityLabel="Delete video"
              variant="ghost"
              size={36}
              onClick={() => actions.onDeleteMedia(pos)}
            />
          </div>
        ) : null}
      </div>
    </NodeViewWrapper>
  );
}