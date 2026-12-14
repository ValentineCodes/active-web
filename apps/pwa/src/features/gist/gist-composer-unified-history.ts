'use client';

import type { Editor } from '@tiptap/core';
import type { Transaction } from '@tiptap/pm/state';
import { useCallback, useRef, useState, type RefObject } from 'react';

import {
  createGistTitleHistoryGroupState,
  inferGistTitleChangeKind,
  recordGistTitleHistoryEntry,
  type GistComposerHistoryEntry,
} from '@/features/gist/gist-composer-title-history';

function focusGistTitleAtEnd(titleEl: HTMLTextAreaElement | null) {
  if (!titleEl) return;
  titleEl.focus();
  const end = titleEl.value.length;
  titleEl.setSelectionRange(end, end);
}

function gistBodyTransactionAddsToUnifiedHistory(transaction: Transaction) {
  if (!transaction.docChanged) return false;
  if (transaction.getMeta('addToHistory') === false) return false;
  return true;
}

export function useGistComposerUnifiedHistory({
  editor,
  title,
  setTitle,
  titleInputRef,
}: {
  editor: Editor | null;
  title: string;
  setTitle: (value: string) => void;
  titleInputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const pastRef = useRef<GistComposerHistoryEntry[]>([]);
  const futureRef = useRef<GistComposerHistoryEntry[]>([]);
  const titleGroupRef = useRef(createGistTitleHistoryGroupState());
  const titlePastePendingRef = useRef(false);
  const applyingHistoryRef = useRef(false);
  const [revision, setRevision] = useState(0);
  const bumpHistory = useCallback(() => setRevision((value) => value + 1), []);

  const recordBodyTransaction = useCallback(
    (transaction: Transaction) => {
      if (applyingHistoryRef.current) return;
      if (!gistBodyTransactionAddsToUnifiedHistory(transaction)) return;
      pastRef.current.push({ field: 'body' });
      futureRef.current = [];
      bumpHistory();
    },
    [bumpHistory],
  );

  const noteTitlePaste = useCallback(() => {
    titlePastePendingRef.current = true;
  }, []);

  const recordTitleChange = useCallback(
    (previous: string, next: string) => {
      if (applyingHistoryRef.current || previous === next) return;
      const kind = inferGistTitleChangeKind(previous, next, titlePastePendingRef.current);
      titlePastePendingRef.current = false;
      const addedEntry = recordGistTitleHistoryEntry(
        pastRef.current,
        previous,
        next,
        Date.now(),
        kind,
        titleGroupRef.current,
      );
      futureRef.current = [];
      if (addedEntry) bumpHistory();
    },
    [bumpHistory],
  );

  const undo = useCallback(() => {
    const entry = pastRef.current.pop();
    if (!entry) return;

    applyingHistoryRef.current = true;
    try {
      if (entry.field === 'title') {
        setTitle(entry.previous);
        focusGistTitleAtEnd(titleInputRef.current);
        futureRef.current.push(entry);
        titleGroupRef.current = createGistTitleHistoryGroupState();
      } else if (editor?.can().undo()) {
        editor.chain().focus().undo().run();
        futureRef.current.push({ field: 'body' });
      } else {
        pastRef.current.push(entry);
      }
    } finally {
      applyingHistoryRef.current = false;
      bumpHistory();
    }
  }, [bumpHistory, editor, setTitle, titleInputRef]);

  const redo = useCallback(() => {
    const entry = futureRef.current.pop();
    if (!entry) return;

    applyingHistoryRef.current = true;
    try {
      if (entry.field === 'title') {
        setTitle(entry.next);
        focusGistTitleAtEnd(titleInputRef.current);
        pastRef.current.push(entry);
        titleGroupRef.current = createGistTitleHistoryGroupState();
      } else if (editor?.can().redo()) {
        editor.chain().focus().redo().run();
        pastRef.current.push({ field: 'body' });
      } else {
        futureRef.current.push(entry);
      }
    } finally {
      applyingHistoryRef.current = false;
      bumpHistory();
    }
  }, [bumpHistory, editor, setTitle, titleInputRef]);

  const canUndo = pastRef.current.length > 0;
  const canRedo = futureRef.current.length > 0;

  void revision;

  return {
    recordBodyTransaction,
    noteTitlePaste,
    recordTitleChange,
    undo,
    redo,
    canUndo,
    canRedo,
  };
}