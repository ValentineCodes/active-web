import { Extension, Node, mergeAttributes, wrappingInputRule } from '@tiptap/core';
import { BulletList } from '@tiptap/extension-list/bullet-list';
import { ListItem } from '@tiptap/extension-list/item';
import { ListKeymap } from '@tiptap/extension-list/keymap';
import { OrderedList } from '@tiptap/extension-list/ordered-list';

import {
  clearGistListFormatting,
  getActiveGistListType,
  gistListWrapperNames,
  setGistListType,
} from '@/features/gist/gist-editor-list';
import { GistListInputFocus } from '@/features/gist/gist-list-input-focus';

const gistAsteriskListInputRegex = /^\s*\*\s$/;
const gistDashListInputRegex = /^\s*-\s$/;

export const GistBulletList = BulletList.extend({
  addOptions() {
    const parent = this.parent?.();
    if (!parent) {
      return {
        itemTypeName: 'listItem',
        HTMLAttributes: { class: 'gist-list-bullet' },
        keepMarks: false,
        keepAttributes: false,
      };
    }
    return {
      ...parent,
      HTMLAttributes: { ...parent.HTMLAttributes, class: 'gist-list-bullet' },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'ul',
        getAttrs: (node) => {
          if (node instanceof HTMLElement && node.hasAttribute('data-gist-dash-list')) {
            return false;
          }
          return null;
        },
      },
    ];
  },
  addInputRules() {
    return [
      wrappingInputRule({
        find: gistAsteriskListInputRegex,
        type: this.type,
      }),
    ];
  },
});

export const GistDashList = Node.create({
  name: 'gistDashList',
  addOptions() {
    return {
      itemTypeName: 'listItem',
      HTMLAttributes: { class: 'gist-list-dash', 'data-gist-dash-list': '' },
      keepMarks: false,
      keepAttributes: false,
    };
  },
  group: 'block list',
  content() {
    return `${this.options.itemTypeName}+`;
  },
  parseHTML() {
    return [{ tag: 'ul[data-gist-dash-list]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['ul', mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), 0];
  },
  addCommands() {
    return {
      toggleGistDashList: () => ({ commands }) => {
        return commands.toggleList(this.name, this.options.itemTypeName, this.options.keepMarks);
      },
    };
  },
  addInputRules() {
    return [
      wrappingInputRule({
        find: gistDashListInputRegex,
        type: this.type,
      }),
    ];
  },
});

export const GistOrderedList = OrderedList.extend({
  addOptions() {
    const parent = this.parent?.();
    if (!parent) {
      return {
        itemTypeName: 'listItem',
        HTMLAttributes: { class: 'gist-list-ordered' },
        keepMarks: false,
        keepAttributes: false,
      };
    }
    return {
      ...parent,
      HTMLAttributes: { ...parent.HTMLAttributes, class: 'gist-list-ordered' },
    };
  },
});

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    gistDashList: {
      toggleGistDashList: () => ReturnType;
    };
    gistList: {
      setGistBulletList: () => ReturnType;
      setGistDashList: () => ReturnType;
      setGistOrderedList: () => ReturnType;
      clearGistListFormatting: () => ReturnType;
    };
  }
}

export const GistListCommands = Extension.create({
  name: 'gistListCommands',
  addCommands() {
    return {
      setGistBulletList:
        () =>
        ({ editor }) =>
          setGistListType(editor, 'bulletList'),
      setGistDashList:
        () =>
        ({ editor }) =>
          setGistListType(editor, 'gistDashList'),
      setGistOrderedList:
        () =>
        ({ editor }) =>
          setGistListType(editor, 'orderedList'),
      clearGistListFormatting:
        () =>
        ({ editor }) =>
          clearGistListFormatting(editor),
    };
  },
});

export function createGistListExtensions() {
  return [
    GistBulletList,
    GistOrderedList,
    GistDashList,
    ListItem,
    ListKeymap.configure({
      listTypes: [
        {
          itemName: 'listItem',
          wrapperNames: [...gistListWrapperNames],
        },
        {
          itemName: 'taskItem',
          wrapperNames: ['taskList'],
        },
      ],
    }),
    GistListCommands,
    GistListInputFocus,
  ];
}

export { getActiveGistListType };
export type { GistListWrapperName } from '@/features/gist/gist-editor-list';