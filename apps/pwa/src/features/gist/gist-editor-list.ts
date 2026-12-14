import type { Editor } from '@tiptap/core';

export const gistListWrapperNames = ['bulletList', 'gistDashList', 'orderedList'] as const;

export type GistListWrapperName = (typeof gistListWrapperNames)[number];

export function getActiveGistListType(editor: Editor): GistListWrapperName | null {
  for (const name of gistListWrapperNames) {
    if (editor.isActive(name)) return name;
  }
  return null;
}

export function setGistListType(editor: Editor, target: GistListWrapperName): boolean {
  const active = getActiveGistListType(editor);
  if (active === target) return true;

  let chain = editor.chain();
  if (active) {
    chain = chain.toggleList(active, 'listItem', false);
  }
  return chain.toggleList(target, 'listItem', false).run();
}

export function clearGistListFormatting(editor: Editor): boolean {
  const active = getActiveGistListType(editor);
  if (!active) return false;
  return editor.chain().liftListItem('listItem').run();
}