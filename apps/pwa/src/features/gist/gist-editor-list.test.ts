import { Editor } from '@tiptap/core';
import Document from '@tiptap/extension-document';
import Paragraph from '@tiptap/extension-paragraph';
import Text from '@tiptap/extension-text';
import { describe, expect, it } from 'vitest';

import { clearGistListFormatting, setGistListType } from '@/features/gist/gist-editor-list';
import { createGistListExtensions, getActiveGistListType } from '@/features/gist/gist-list-extensions';

function createListEditor(content?: object) {
  return new Editor({
    extensions: [Document, Paragraph, Text, ...createGistListExtensions()],
    content: content ?? {
      type: 'doc',
      content: [{ type: 'paragraph' }],
    },
  });
}

describe('gist list commands', () => {
  it('switches between list types with only one active wrapper', () => {
    const editor = createListEditor();
    editor.commands.setTextSelection(1);
    expect(setGistListType(editor, 'gistDashList')).toBe(true);
    expect(getActiveGistListType(editor)).toBe('gistDashList');
    expect(setGistListType(editor, 'orderedList')).toBe(true);
    expect(getActiveGistListType(editor)).toBe('orderedList');
    expect(editor.isActive('gistDashList')).toBe(false);
    editor.destroy();
  });

  it('lifts the current item out of a list when clearing formatting', () => {
    const editor = createListEditor({
      type: 'doc',
      content: [
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Item' }] }],
            },
          ],
        },
      ],
    });
    editor.commands.setTextSelection(4);
    expect(clearGistListFormatting(editor)).toBe(true);
    expect(getActiveGistListType(editor)).toBe(null);
    expect(editor.getJSON().content?.[0]?.type).toBe('paragraph');
    editor.destroy();
  });
});