import Bold from '@tiptap/extension-bold';
import Document from '@tiptap/extension-document';
import Dropcursor from '@tiptap/extension-dropcursor';
import Gapcursor from '@tiptap/extension-gapcursor';
import History from '@tiptap/extension-history';
import Italic from '@tiptap/extension-italic';
import Link from '@tiptap/extension-link';
import Paragraph from '@tiptap/extension-paragraph';
import Strike from '@tiptap/extension-strike';
import Text from '@tiptap/extension-text';
import Underline from '@tiptap/extension-underline';
import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';

import { GistImageNodeView } from '@/components/gist/GistImageNodeView';
import { GistVideoNodeView } from '@/components/gist/GistVideoNodeView';
import { createGistListExtensions } from '@/features/gist/gist-list-extensions';

export const GistImage = Node.create({
  name: 'gistImage',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,
  addAttributes() {
    return {
      localMediaId: { default: null },
      localPreviewUri: { default: null },
      alt: { default: null },
      storagePath: { default: null },
      isCover: { default: false },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-gist-image]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-gist-image': '' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(GistImageNodeView);
  },
});

export const GistVideo = Node.create({
  name: 'gistVideo',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,
  addAttributes() {
    return {
      localMediaId: { default: null },
      localPreviewUri: { default: null },
      posterUri: { default: null },
      posterLocalMediaId: { default: null },
      durationMs: { default: null },
      storagePath: { default: null },
      posterPath: { default: null },
      isCover: { default: false },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-gist-video]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-gist-video': '' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(GistVideoNodeView);
  },
});

export function createGistEditorExtensions() {
  return [
    Document,
    Paragraph,
    Text,
    Bold,
    Italic,
    Underline,
    Strike,
    Link.configure({
      openOnClick: false,
      enableClickSelection: false,
      autolink: true,
      linkOnPaste: true,
      HTMLAttributes: {
        class: 'gist-editor-link',
        rel: 'noopener noreferrer',
        target: '_blank',
      },
    }),
    History,
    Dropcursor,
    Gapcursor,
    ...createGistListExtensions(),
    GistImage,
    GistVideo,
  ];
}