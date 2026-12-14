import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';

import { GIST_KEYBOARD_SCROLL_TRACK_MS } from '@/features/gist/gist-editor-focus';

const gistListInputFocusKey = new PluginKey('gistListInputFocus');

/** Covers focus + selection handlers and the keyboard scroll rAF loop after list input rules. */
const GIST_LIST_INPUT_SCROLL_SUPPRESS_MS = GIST_KEYBOARD_SCROLL_TRACK_MS + 120;

declare module '@tiptap/core' {
  interface Storage {
    gistListInputFocus: {
      suppressCaretScrollUntil: number;
    };
  }
}

function findComposerScrollRoot(dom: HTMLElement): HTMLElement | null {
  let el: HTMLElement | null = dom;
  while (el) {
    const { overflowY } = window.getComputedStyle(el);
    if (overflowY === 'auto' || overflowY === 'scroll') return el;
    el = el.parentElement;
  }
  return null;
}

function captureVerticalScrollState(dom: HTMLElement) {
  const scrollRoot = findComposerScrollRoot(dom);
  return {
    scrollRoot,
    scrollTop: scrollRoot?.scrollTop ?? 0,
    windowScrollY: window.scrollY,
    visualViewportOffsetTop: window.visualViewport?.offsetTop ?? 0,
  };
}

function restoreVerticalScrollState(state: ReturnType<typeof captureVerticalScrollState>) {
  if (state.scrollRoot) state.scrollRoot.scrollTop = state.scrollTop;
  if (window.scrollY !== state.windowScrollY) {
    window.scrollTo({ top: state.windowScrollY, left: window.scrollX });
  }
}

function focusEditorWithoutScroll(dom: HTMLElement) {
  try {
    dom.focus({ preventScroll: true });
  } catch {
    dom.focus();
  }
}

/** Mobile Safari drops the keyboard when input rules restructure the doc — refocus without moving the viewport. */
export const GistListInputFocus = Extension.create({
  name: 'gistListInputFocus',
  addStorage() {
    return {
      suppressCaretScrollUntil: 0,
    };
  },
  addProseMirrorPlugins() {
    const { editor } = this;
    return [
      new Plugin({
        key: gistListInputFocusKey,
        appendTransaction(transactions) {
          const fromInputRule = transactions.some((transaction) => transaction.getMeta('inputRule'));
          if (!fromInputRule) return null;

          const scrollState = captureVerticalScrollState(editor.view.dom);
          editor.storage.gistListInputFocus.suppressCaretScrollUntil =
            Date.now() + GIST_LIST_INPUT_SCROLL_SUPPRESS_MS;

          queueMicrotask(() => {
            if (editor.isDestroyed) return;
            focusEditorWithoutScroll(editor.view.dom);
            restoreVerticalScrollState(scrollState);
            requestAnimationFrame(() => {
              restoreVerticalScrollState(scrollState);
            });
          });
          return null;
        },
      }),
    ];
  },
});

export function shouldSuppressGistCaretScroll(editor: {
  storage: { gistListInputFocus?: { suppressCaretScrollUntil?: number } };
}) {
  const until = editor.storage.gistListInputFocus?.suppressCaretScrollUntil ?? 0;
  return until > Date.now();
}