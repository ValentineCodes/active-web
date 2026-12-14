'use client';

import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';

import {
  GistMediaNodeShell,
  GistMediaSelectedOverlayActions,
} from '@/components/gist/GistMediaNodeChrome';
import { selectGistMediaNodeWithoutEditorFocus } from '@/features/gist/gist-editor-commands';
import { useGistMediaActions } from '@/features/gist/gist-media-actions';
import { gistLocalMediaPreview } from '@/features/gist/gist-local-media';

export function GistImageNodeView({ node, selected, getPos, editor }: NodeViewProps) {
  const actions = useGistMediaActions();
  const uri = gistLocalMediaPreview(
    typeof node.attrs.localMediaId === 'string' ? node.attrs.localMediaId : null,
    typeof node.attrs.localPreviewUri === 'string' ? node.attrs.localPreviewUri : null,
  );
  const pos = typeof getPos === 'function' ? getPos() : null;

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
          <GistMediaSelectedOverlayActions
            replaceIcon="image-outline"
            replaceLabel="Replace image"
            onReplace={() => void actions.onReplaceImage(pos)}
            onDelete={() => actions.onDeleteMedia(pos)}
          />
        ) : null}
      </GistMediaNodeShell>
    </NodeViewWrapper>
  );
}