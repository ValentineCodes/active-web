'use client';

import { NodeViewWrapper, useEditorState, type NodeViewProps } from '@tiptap/react';

import { GistMediaNodeShell, GistMediaSelectedOverlayActions } from '@/components/gist/GistMediaNodeChrome';
import { selectGistMediaNodeWithoutEditorFocus } from '@/features/gist/gist-editor-commands';
import { useOptionalGistMediaActions } from '@/features/gist/gist-media-actions';
import { gistImplicitCoverMediaPos } from '@/features/gist/gist-hero-media';
import { gistLocalMediaPreview } from '@/features/gist/gist-local-media';
import { useRequestAttachmentUrl } from '@/features/requests/request-attachment-url';

export function GistImageNodeView({ node, selected, getPos, editor }: NodeViewProps) {
  const actions = useOptionalGistMediaActions();
  const editable = editor.isEditable;
  const localUri = gistLocalMediaPreview(
    typeof node.attrs.localMediaId === 'string' ? node.attrs.localMediaId : null,
    typeof node.attrs.localPreviewUri === 'string' ? node.attrs.localPreviewUri : null,
  );
  const storagePath =
    typeof node.attrs.storagePath === 'string' ? node.attrs.storagePath : null;
  const attachment = useRequestAttachmentUrl(localUri ? null : storagePath);
  const uri = localUri ?? attachment.data ?? null;
  const mediaLoading = Boolean(!localUri && storagePath && attachment.isPending);
  const mediaMissing = Boolean(!localUri && storagePath && !attachment.isPending && !attachment.data);
  const pos = typeof getPos === 'function' ? getPos() : null;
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
        ) : mediaLoading ? (
          <div className="flex aspect-video items-center justify-center text-sm text-muted">Loading…</div>
        ) : mediaMissing ? (
          <div className="flex aspect-video items-center justify-center text-sm text-muted">Image unavailable</div>
        ) : (
          <div className="flex aspect-video items-center justify-center text-sm text-muted">Image unavailable</div>
        )}
        {editable && selected && typeof pos === 'number' && actions ? (
          <GistMediaSelectedOverlayActions
            replaceIcon="image-outline"
            replaceLabel="Replace image"
            onReplace={() => void actions.onReplaceImage(pos)}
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