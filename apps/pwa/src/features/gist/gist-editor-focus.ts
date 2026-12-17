'use client';

import type { Editor } from '@tiptap/core';
import { useLayoutEffect, type RefObject } from 'react';

import { scrollGistSelectionIntoView } from '@/features/gist/gist-editor-commands';

export const GIST_KEYBOARD_SCROLL_TRACK_MS = 450;

export function scheduleGistSelectionScrollIntoView(
  editor: Editor,
  scrollRoot: HTMLElement | null,
  toolbarEl: HTMLElement | null = null,
) {
  if (!scrollRoot) return;
  const suppressScrollUntil = editor.storage.gistListInputFocus?.suppressCaretScrollUntil ?? 0;
  if (suppressScrollUntil > Date.now()) return;

  const tick = () => {
    scrollGistSelectionIntoView(editor, scrollRoot, toolbarEl);
  };

  tick();
  requestAnimationFrame(tick);

  const started = performance.now();
  const trackFrames = () => {
    const suppressedUntil = editor.storage.gistListInputFocus?.suppressCaretScrollUntil ?? 0;
    if (suppressedUntil <= Date.now()) tick();
    if (performance.now() - started < GIST_KEYBOARD_SCROLL_TRACK_MS) {
      requestAnimationFrame(trackFrames);
    }
  };
  requestAnimationFrame(trackFrames);

  const vv = window.visualViewport;
  if (!vv) return;

  const onViewportChange = () => tick();
  vv.addEventListener('resize', onViewportChange);
  vv.addEventListener('scroll', onViewportChange);
  window.setTimeout(() => {
    vv.removeEventListener('resize', onViewportChange);
    vv.removeEventListener('scroll', onViewportChange);
    tick();
  }, GIST_KEYBOARD_SCROLL_TRACK_MS + 80);
}

export function focusGistEditorAfterPicker(
  editor: Editor,
  scrollRoot: HTMLElement | null,
  toolbarEl: HTMLElement | null = null,
) {
  window.requestAnimationFrame(() => {
    editor.commands.focus('end');
    scheduleGistSelectionScrollIntoView(editor, scrollRoot, toolbarEl);
  });
}

/** Same timing/retries as request create step 0 ({@link RequestCreateWizard}). */
export function useGistComposerTitleMountFocus(
  titleInputRef: RefObject<HTMLTextAreaElement | null>,
) {
  useLayoutEffect(() => {
    const ref = titleInputRef;
    const startDelayMs = 450;
    let cancelled = false;
    let timeoutId = 0;
    let rafId = 0;
    let attempts = 0;

    const focusTarget = () => {
      if (cancelled) return;
      const el = ref.current;
      if (el) {
        try {
          el.focus({ preventScroll: true });
        } catch {
          el.focus();
        }
        return;
      }
      attempts += 1;
      if (attempts < 24) {
        rafId = requestAnimationFrame(focusTarget);
      }
    };

    timeoutId = window.setTimeout(() => {
      focusTarget();
    }, startDelayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      cancelAnimationFrame(rafId);
    };
  }, [titleInputRef]);
}

/** Tiptap mount can steal focus after the title delay — reclaim for a blank draft. */
export function useGistComposerTitleFocusAfterEditor(
  editor: Editor | null,
  titleInputRef: RefObject<HTMLTextAreaElement | null>,
  isBlankDraft: boolean,
) {
  useLayoutEffect(() => {
    if (!editor || !isBlankDraft) return;
    if (editor.isFocused) return;

    const titleEl = titleInputRef.current;
    if (titleEl && document.activeElement === titleEl) return;

    editor.commands.blur();

    let cancelled = false;
    let timeoutId = 0;
    let rafId = 0;
    let attempts = 0;

    const focusTarget = () => {
      if (cancelled) return;
      const el = titleInputRef.current;
      if (el) {
        try {
          el.focus({ preventScroll: true });
        } catch {
          el.focus();
        }
        const end = el.value.length;
        el.setSelectionRange(end, end);
        return;
      }
      attempts += 1;
      if (attempts < 24) {
        rafId = requestAnimationFrame(focusTarget);
      }
    };

    timeoutId = window.setTimeout(focusTarget, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      cancelAnimationFrame(rafId);
    };
  }, [editor, isBlankDraft, titleInputRef]);
}