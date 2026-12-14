import type { Editor } from '@tiptap/core';

import { scrollGistSelectionIntoView } from '@/features/gist/gist-editor-commands';

export function focusGistEditorAfterPicker(
  editor: Editor,
  scrollRoot: HTMLElement | null,
  toolbarEl: HTMLElement | null = null,
) {
  window.requestAnimationFrame(() => {
    editor.commands.focus('end');
    scrollGistSelectionIntoView(editor, scrollRoot, toolbarEl);
    window.requestAnimationFrame(() => {
      scrollGistSelectionIntoView(editor, scrollRoot, toolbarEl);
    });
  });
}