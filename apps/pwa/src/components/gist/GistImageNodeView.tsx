'use client';

import type { ReactNode } from 'react';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';

import { useGistMediaActions } from '@/features/gist/gist-media-actions';
import { gistLocalMediaPreview } from '@/features/gist/gist-local-media';
import { IconButton } from '@/components/ui/IconButton';
import { cn } from '@/lib/cn';

export function GistImageNodeView({ node, selected, getPos, editor }: NodeViewProps) {
  const actions = useGistMediaActions();
  const uri = gistLocalMediaPreview(
    typeof node.attrs.localMediaId === 'string' ? node.attrs.localMediaId : null,
    typeof node.attrs.localPreviewUri === 'string' ? node.attrs.localPreviewUri : null,
  );
  const pos = typeof getPos === 'function' ? getPos() : null;

  return (
    <NodeViewWrapper as="div" className="gist-media-node" contentEditable={false}>
      <GistImageBlock
        selected={selected}
        data-gist-media=""
        onSelect={() => {
          if (typeof pos !== 'number') return;
          editor.chain().focus().setNodeSelection(pos).run();
        }}
      >
        {uri ? (
          <img
            key={uri}
            src={uri}
            alt=""
            className="max-h-96 w-full object-contain"
            draggable={false}
            loading="eager"
            decoding="async"
          />
        ) : (
          <div className="flex aspect-video items-center justify-center text-sm text-muted">Image unavailable</div>
        )}
        {selected && typeof pos === 'number' ? (
          <GistImageActions
            onReplace={() => void actions.onReplaceImage(pos)}
            onDelete={() => actions.onDeleteMedia(pos)}
          />
        ) : null}
      </GistImageBlock>
    </NodeViewWrapper>
  );
}

function GistImageBlock({
  selected,
  onSelect,
  children,
  'data-gist-media': dataGistMedia,
}: {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
  'data-gist-media'?: string;
}) {
  return (
    <div
      role="button"
      tabIndex={-1}
      data-gist-media={dataGistMedia}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      className={cn(
        'overflow-hidden rounded-2xl bg-surface',
        selected ? 'ring-2 ring-active' : '',
      )}
    >
      {children}
    </div>
  );
}

function GistImageActions({
  onReplace,
  onDelete,
}: {
  onReplace: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex flex-row justify-end gap-1 border-t border-hairline px-2 py-1">
      <IconButton icon="image-outline" accessibilityLabel="Replace image" variant="ghost" size={36} onClick={onReplace} />
      <IconButton icon="close-circle-outline" accessibilityLabel="Delete image" variant="ghost" size={36} onClick={onDelete} />
    </div>
  );
}