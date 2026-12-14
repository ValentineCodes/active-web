import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';

import type { GistImageAttrs, GistVideoAttrs } from '@/features/gist/document-schema';
import { gistScrollVisibleBottom } from '@/features/gist/gist-floating-toolbar-layout';

function focusCaretInTrailingParagraph(editor: Editor) {
  const { doc } = editor.state;
  const lastChild = doc.lastChild;
  if (!lastChild || lastChild.type.name !== 'paragraph') {
    editor.commands.focus('end');
    editor.view.focus();
    return;
  }

  let pos = doc.content.size - lastChild.nodeSize;
  pos = Math.min(pos + 1, doc.content.size);
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(doc, pos)));
  editor.view.focus();
}

function insertBlocksWithTrailingParagraph(
  editor: Editor,
  blocks: Array<{ type: string; attrs?: Record<string, unknown> }>,
) {
  editor
    .chain()
    .focus()
    .insertContent([...blocks, { type: 'paragraph' }])
    .run();
  focusCaretInTrailingParagraph(editor);
}

type GistInsertBlock =
  | { type: 'gistImage'; attrs: GistImageAttrs }
  | { type: 'gistVideo'; attrs: GistVideoAttrs };

export function insertGistMediaBlocks(editor: Editor, blocks: GistInsertBlock[]) {
  if (blocks.length === 0) return;
  insertBlocksWithTrailingParagraph(editor, blocks);
}

export function insertGistImage(editor: Editor, attrs: GistImageAttrs) {
  insertGistMediaBlocks(editor, [{ type: 'gistImage', attrs }]);
}

export function insertGistVideo(editor: Editor, attrs: GistVideoAttrs) {
  insertGistMediaBlocks(editor, [{ type: 'gistVideo', attrs }]);
}

export function updateGistImageAt(editor: Editor, pos: number, attrs: Partial<GistImageAttrs>) {
  const node = editor.state.doc.nodeAt(pos);
  if (!node || node.type.name !== 'gistImage') return;
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
      return true;
    })
    .run();
}

export function updateGistVideoAt(editor: Editor, pos: number, attrs: Partial<GistVideoAttrs>) {
  const node = editor.state.doc.nodeAt(pos);
  if (!node || node.type.name !== 'gistVideo') return;
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
      return true;
    })
    .run();
}

export function deleteGistBlockAt(editor: Editor, pos: number): string | undefined {
  const node = editor.state.doc.nodeAt(pos);
  if (!node) return;
  const localMediaId =
    typeof node.attrs.localMediaId === 'string' ? node.attrs.localMediaId : null;
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      tr.delete(pos, pos + node.nodeSize);
      return true;
    })
    .run();
  return localMediaId ?? undefined;
}

export function scrollGistSelectionIntoView(
  editor: Editor,
  scrollRoot: HTMLElement | null,
  toolbarEl: HTMLElement | null = null,
) {
  if (!scrollRoot) return;
  const { view } = editor;
  const { from } = view.state.selection;
  const coords = view.coordsAtPos(from);
  const rootRect = scrollRoot.getBoundingClientRect();
  const headerClearance = 72;
  const visibleBottom = gistScrollVisibleBottom(scrollRoot, toolbarEl);
  const caretBottom = coords.bottom;
  const caretTop = coords.top;

  if (caretBottom > visibleBottom) {
    scrollRoot.scrollTop += caretBottom - visibleBottom + 8;
  } else if (caretTop < rootRect.top + headerClearance) {
    scrollRoot.scrollTop -= rootRect.top + headerClearance - caretTop;
  }
}