'use client';

import type { Editor } from '@tiptap/core';
import { getMarkRange } from '@tiptap/core';
import { useCallback, useEffect, useRef, useState } from 'react';

export function openGistEditorLinkHref(href: string) {
  const trimmed = href.trim();
  if (!trimmed) return;
  window.open(trimmed, '_blank', 'noopener,noreferrer');
}

export function gistEditorLinkHrefFromTarget(
  editorRoot: HTMLElement,
  target: EventTarget | null,
): string | null {
  if (!(target instanceof HTMLElement)) return null;
  const anchor = target.closest('a');
  if (!anchor || !editorRoot.contains(anchor)) return null;
  const href = anchor.getAttribute('href');
  if (!href || href.trim().length === 0) return null;
  return href;
}

export type GistEditorLinkDraft = {
  from: number;
  to: number;
  selectedText: string;
  href: string;
  hadLink: boolean;
};

export function readGistEditorLinkDraft(editor: Editor): GistEditorLinkDraft | null {
  if (!editor.isEditable) return null;
  let { from, to } = editor.state.selection;
  const hadLink = editor.isActive('link');
  if (from === to && hadLink) {
    const linkMark = editor.schema.marks.link;
    if (!linkMark) throw new Error('Gist editor is missing the link mark.');
    const $pos = editor.state.doc.resolve(from);
    const range = getMarkRange($pos, linkMark);
    if (range) {
      from = range.from;
      to = range.to;
    }
  }
  const selectedText = editor.state.doc.textBetween(from, to, '');
  const hrefAttr = editor.getAttributes('link').href;
  const href = typeof hrefAttr === 'string' ? hrefAttr : '';
  return { from, to, selectedText, href, hadLink };
}

export function applyGistEditorLink(
  editor: Editor,
  draft: GistEditorLinkDraft,
  url: string,
  name: string,
) {
  const href = url.trim();
  if (!href) return;

  const linkedText = name.trim() || draft.selectedText || href;

  if (draft.from === draft.to && !draft.hadLink) {
    editor
      .chain()
      .focus()
      .setTextSelection({ from: draft.from, to: draft.to })
      .insertContent({
        type: 'text',
        text: linkedText,
        marks: [{ type: 'link', attrs: { href } }],
      })
      .run();
    return;
  }

  if (draft.from === draft.to && draft.hadLink) {
    editor
      .chain()
      .focus()
      .setTextSelection({ from: draft.from, to: draft.to })
      .extendMarkRange('link')
      .setLink({ href })
      .run();
    return;
  }

  editor
    .chain()
    .focus()
    .setTextSelection({ from: draft.from, to: draft.to })
    .insertContent({
      type: 'text',
      text: linkedText,
      marks: [{ type: 'link', attrs: { href } }],
    })
    .run();
}

export function removeGistEditorLink(editor: Editor, draft: GistEditorLinkDraft) {
  editor
    .chain()
    .focus()
    .setTextSelection({ from: draft.from, to: draft.to })
    .extendMarkRange('link')
    .unsetLink()
    .run();
}

export function useGistEditorLinkSheet(editor: Editor | null) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [showRemove, setShowRemove] = useState(false);
  const draftRef = useRef<GistEditorLinkDraft | null>(null);
  const urlInputRef = useRef<HTMLTextAreaElement>(null);

  const restoreEditorSelection = useCallback(() => {
    const draft = draftRef.current;
    if (!editor || !draft) return;
    editor.chain().focus().setTextSelection({ from: draft.from, to: draft.to }).run();
  }, [editor]);

  const openSheet = useCallback(() => {
    if (!editor) return;
    const draft = readGistEditorLinkDraft(editor);
    if (!draft) return;
    draftRef.current = draft;
    const isNewAtCursor = draft.from === draft.to && !draft.hadLink;
    setUrl(isNewAtCursor ? '' : draft.href);
    setName(isNewAtCursor ? '' : draft.selectedText);
    setShowRemove(draft.hadLink || draft.href.length > 0);
    setOpen(true);
  }, [editor]);

  const closeSheet = useCallback(() => {
    setOpen(false);
    draftRef.current = null;
  }, []);

  const cancel = useCallback(() => {
    restoreEditorSelection();
    closeSheet();
  }, [closeSheet, restoreEditorSelection]);

  const apply = useCallback(() => {
    const draft = draftRef.current;
    if (!editor || !draft) return;
    applyGistEditorLink(editor, draft, url, name);
    closeSheet();
  }, [closeSheet, editor, name, url]);

  const remove = useCallback(() => {
    const draft = draftRef.current;
    if (!editor || !draft) return;
    removeGistEditorLink(editor, draft);
    closeSheet();
  }, [closeSheet, editor]);

  useEffect(() => {
    if (!open) return;
    const id = window.requestAnimationFrame(() => {
      urlInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  const canApply = url.trim().length > 0;

  return {
    open,
    url,
    setUrl,
    name,
    setName,
    urlInputRef,
    openSheet,
    cancel,
    apply,
    remove,
    canApply,
    showRemove,
  };
}