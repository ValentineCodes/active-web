'use client';

import type { Editor } from '@tiptap/core';
import type { Transaction } from '@tiptap/pm/state';
import { EditorContent, useEditor } from '@tiptap/react';
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';

import { CREATE_TITLE_LIMITS } from '@/config/index';
import { countGistMedia, EMPTY_GIST_BODY } from '@/features/gist/document-schema';
import { createGistEditorExtensions } from '@/features/gist/gist-extensions';
import { setGistCoverAt } from '@/features/gist/gist-editor-commands';
import {
  scheduleGistSelectionScrollIntoView,
  useGistComposerTitleFocusAfterEditor,
  useGistComposerTitleMountFocus,
} from '@/features/gist/gist-editor-focus';
import { shouldSuppressGistCaretScroll } from '@/features/gist/gist-list-input-focus';
import { GistMediaActionsProvider } from '@/features/gist/gist-media-actions';
import {
  gistEditorLinkHrefFromTarget,
  openGistEditorLinkHref,
} from '@/features/gist/gist-editor-link';
import { useGistComposerUnifiedHistory } from '@/features/gist/gist-composer-unified-history';
import { useDiscardGistDraftOnLeave } from '@/features/gist/use-discard-gist-draft';
import {
  GistComposerFloatingToolbar,
  useGistMediaInsertHandlers,
} from '@/components/gist/GistComposerToolbar';
import { GistPostFeelSheet } from '@/components/gist/GistPostFeelSheet';
import { DEFAULT_GIST_POST_FEEL, type GistPostFeel } from '@/features/gist/gist-post-feel';
import { useGistComposerPost } from '@/features/gist/use-gist-composer-post';
import { RequestLocationModal } from '@/components/RequestLocationModal';
import { RequestPostSubmitOverlay } from '@/components/request-flow/RequestPostSubmitOverlay';
import { KeyboardStickyFooter } from '@/components/layout/KeyboardStickyFooter';
import { IconButton } from '@/components/ui/IconButton';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

function focusGistEditorEnd(editor: Editor) {
  editor.chain().focus('end').run();
}

function gistBodyHasContent(editor: Editor | null) {
  if (!editor) return false;
  if (editor.getText().trim().length > 0) return true;
  const media = countGistMedia(editor.getJSON());
  return media.images + media.videos > 0;
}

function gistComposerIsEmpty(title: string, editor: Editor | null) {
  return title.trim().length === 0 && !gistBodyHasContent(editor);
}

function focusGistTitleAtEnd(titleEl: HTMLTextAreaElement | null) {
  if (!titleEl) return;
  titleEl.focus();
  const end = titleEl.value.length;
  titleEl.setSelectionRange(end, end);
}

function isSelectionInListItem(view: Editor['view']) {
  const { $from } = view.state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === 'listItem') return true;
  }
  return false;
}

function focusGistEditorBody(editor: Editor) {
  if (editor.state.doc.textContent.trim().length > 0) {
    editor.chain().focus('end').run();
    return;
  }
  editor.chain().focus().setTextSelection(1).run();
}

export function GistComposer({ onClose }: { onClose: () => void }) {
  const colors = useColors();
  const discardGistDraft = useDiscardGistDraftOnLeave();
  const [title, setTitle] = useState('');
  const [postFeelSheetOpen, setPostFeelSheetOpen] = useState(false);
  const [postFeel, setPostFeel] = useState<GistPostFeel>(DEFAULT_GIST_POST_FEEL);
  const [, setBodyRevision] = useState(0);
  const scrollRootRef = useRef<HTMLDivElement>(null);
  const floatingToolbarRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLTextAreaElement>(null);
  const isComposerEmptyRef = useRef(true);
  const recordBodyTransactionRef = useRef<(transaction: Transaction) => void>(() => {});
  const unifiedHistoryRef = useRef({ undo: () => {}, redo: () => {} });

  const editor = useEditor({
    immediatelyRender: false,
    extensions: createGistEditorExtensions(),
    content: EMPTY_GIST_BODY,
    autofocus: false,
    editorProps: {
      attributes: {
        class: 'gist-prosemirror outline-none',
      },
      transformPastedHTML: () => '',
      handleClick(view, _pos, event) {
        const target = event.target as HTMLElement;
        if (target.closest('[data-gist-media]')) return false;
        if (isComposerEmptyRef.current) {
          event.preventDefault();
          focusGistTitleAtEnd(titleInputRef.current);
          return true;
        }
        const href = gistEditorLinkHrefFromTarget(view.dom, event.target);
        if (href) {
          event.preventDefault();
          event.stopPropagation();
          openGistEditorLinkHref(href);
          return true;
        }
        return false;
      },
      handleKeyDown(view, event) {
        const mod = event.metaKey || event.ctrlKey;
        if (mod && event.key.toLowerCase() === 'z') {
          event.preventDefault();
          if (event.shiftKey) unifiedHistoryRef.current.redo();
          else unifiedHistoryRef.current.undo();
          return true;
        }
        if (event.key !== 'Backspace') return false;
        const { selection } = view.state;
        if (!selection.empty) return false;
        if (isSelectionInListItem(view)) return false;
        const { $from } = selection;
        if ($from.index(0) !== 0 || $from.parentOffset !== 0) return false;
        if ($from.parent.type.name !== 'paragraph') return false;

        event.preventDefault();
        focusGistTitleAtEnd(titleInputRef.current);
        return true;
      },
    },
    onSelectionUpdate: ({ editor: active }) => {
      if (shouldSuppressGistCaretScroll(active)) return;
      scheduleGistSelectionScrollIntoView(active, scrollRootRef.current, floatingToolbarRef.current);
    },
    onFocus: ({ editor: active }) => {
      if (shouldSuppressGistCaretScroll(active)) return;
      scheduleGistSelectionScrollIntoView(active, scrollRootRef.current, floatingToolbarRef.current);
    },
    onTransaction: ({ transaction }) => {
      recordBodyTransactionRef.current(transaction);
    },
    onUpdate: () => {
      setBodyRevision((revision) => revision + 1);
    },
    onCreate: ({ editor: created }) => {
      created.commands.blur();
    },
  });

  const unifiedHistory = useGistComposerUnifiedHistory({
    editor,
    title,
    setTitle,
    titleInputRef,
  });
  recordBodyTransactionRef.current = unifiedHistory.recordBodyTransaction;
  unifiedHistoryRef.current = { undo: unifiedHistory.undo, redo: unifiedHistory.redo };

  const isBlankDraft = gistComposerIsEmpty(title, editor);
  isComposerEmptyRef.current = isBlankDraft;

  const canPostGist = title.trim().length > 0 && gistBodyHasContent(editor);

  useGistComposerTitleMountFocus(titleInputRef);
  useGistComposerTitleFocusAfterEditor(editor, titleInputRef, isBlankDraft);

  const mediaHandlers = useGistMediaInsertHandlers(editor, scrollRootRef, floatingToolbarRef);

  const syncTitleFieldHeight = useCallback(() => {
    const el = titleInputRef.current;
    if (!el) return;
    const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight);
    const minHeight = Number.isFinite(lineHeight) ? lineHeight : 0;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, minHeight)}px`;
  }, []);

  const onTitleChange = (value: string) => {
    const nextTitle = value.replace(/\r?\n/g, '').slice(0, CREATE_TITLE_LIMITS.max);
    unifiedHistory.recordTitleChange(title, nextTitle);
    setTitle(nextTitle);
  };

  useLayoutEffect(() => {
    syncTitleFieldHeight();
  }, [title, syncTitleFieldHeight]);

  const focusBodyFromTitle = useCallback(() => {
    titleInputRef.current?.blur();
    if (!editor) return;
    focusGistEditorBody(editor);
    scheduleGistSelectionScrollIntoView(editor, scrollRootRef.current, floatingToolbarRef.current);
  }, [editor]);

  const handleClose = () => {
    discardGistDraft();
    onClose();
  };

  const focusEditorEnd = useCallback(() => {
    if (!editor) return;
    focusGistEditorEnd(editor);
    scheduleGistSelectionScrollIntoView(editor, scrollRootRef.current, floatingToolbarRef.current);
  }, [editor]);

  const handleBodySurfaceClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement;
      if (target.closest('[data-gist-skip-focus]')) return;
      if (target.closest('[data-gist-media]')) return;
      if (target.closest('.gist-floating-toolbar-inner')) return;
      if (gistComposerIsEmpty(title, editor)) {
        focusGistTitleAtEnd(titleInputRef.current);
        return;
      }
      if (target.closest('.gist-editor-shell')) return;
      focusEditorEnd();
    },
    [editor, focusEditorEnd, title],
  );

  const mediaActions = useMemo(
    () => ({
      onReplaceImage: mediaHandlers.beginReplaceImage,
      onReplaceVideo: mediaHandlers.beginReplaceVideo,
      onDeleteMedia: mediaHandlers.deleteAt,
      onSetCover: (pos: number) => {
        if (!editor) return;
        setGistCoverAt(editor, pos);
      },
    }),
    [editor, mediaHandlers.beginReplaceImage, mediaHandlers.beginReplaceVideo, mediaHandlers.deleteAt],
  );

  const wrapPick = (picker: () => void | Promise<void>) => () => {
    void picker();
  };

  const openPostFeelSheet = useCallback(() => {
    if (!canPostGist) return;
    setPostFeel(DEFAULT_GIST_POST_FEEL);
    setPostFeelSheetOpen(true);
  }, [canPostGist]);

  const closePostFeelSheet = useCallback(() => {
    setPostFeelSheetOpen(false);
  }, []);

  const gistPost = useGistComposerPost({
    editor,
    title,
    onPosted: () => {
      discardGistDraft();
      onClose();
    },
  });

  const confirmPostFromSheet = useCallback(() => {
    setPostFeelSheetOpen(false);
    gistPost.beginLocationStep(postFeel);
  }, [gistPost, postFeel]);

  return (
    <GistMediaActionsProvider value={mediaActions}>
      <KeyboardStickyFooter
        className="relative h-full min-h-[100dvh]"
        scrollRef={scrollRootRef}
        scrollClassName="flex flex-col"
        padForKeyboard={false}
        footer={null}
      >
        <GistComposerFloatingToolbar
          editor={editor}
          toolbarRef={floatingToolbarRef}
          canUndo={unifiedHistory.canUndo}
          canRedo={unifiedHistory.canRedo}
          onUndo={unifiedHistory.undo}
          onRedo={unifiedHistory.redo}
          onBrowseMedia={wrapPick(mediaHandlers.browseGistMedia)}
        />

        <div className="flex min-h-full flex-1 flex-col pb-28" onClick={handleBodySurfaceClick}>
          <header
            data-gist-skip-focus=""
            className="sticky top-0 z-10 flex shrink-0 flex-row items-center gap-2 border-b border-hairline bg-canvas/95 px-4 py-3 backdrop-blur-sm"
          >
            <IconButton
              icon="close"
              variant="surface"
              accessibilityLabel="Close composer"
              onClick={handleClose}
            />
            <h1 className="min-w-0 flex-1 truncate text-xl font-bold text-ink">New gist</h1>
            <button
              type="button"
              disabled={!canPostGist || gistPost.submitting}
              aria-label="Post gist"
              onClick={openPostFeelSheet}
              className={cn(
                'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full active:opacity-70 disabled:opacity-40',
                canPostGist && !gistPost.submitting ? 'bg-active-soft' : 'bg-surface',
              )}
            >
              <IonIcon
                icon={ionIcons.checkmark}
                size={22}
                color={canPostGist && !gistPost.submitting ? colors.active : colors.subtle}
              />
            </button>
          </header>

          <textarea
            ref={titleInputRef}
            autoFocus
            data-gist-skip-focus=""
            enterKeyHint="next"
            value={title}
            rows={1}
            onPaste={() => unifiedHistory.noteTitlePaste()}
            onChange={(event) => onTitleChange(event.target.value)}
            onKeyDown={(event) => {
              const mod = event.metaKey || event.ctrlKey;
              if (mod && event.key.toLowerCase() === 'z') {
                event.preventDefault();
                if (event.shiftKey) unifiedHistory.redo();
                else unifiedHistory.undo();
                return;
              }
              if (event.key === 'Enter') {
                event.preventDefault();
                focusBodyFromTitle();
              }
            }}
            placeholder="What's the latest?"
            maxLength={CREATE_TITLE_LIMITS.max}
            className="gist-title-field block w-full shrink-0 resize-none overflow-x-hidden border-none bg-transparent px-5 py-4 text-2xl font-bold leading-tight text-ink outline-none placeholder:text-subtle"
          />

          <div className="gist-editor-shell flex min-h-0 flex-1 flex-col px-5">
            <EditorContent editor={editor} className="gist-editor-content min-h-0 flex-1" />
          </div>
        </div>
      </KeyboardStickyFooter>
      <GistPostFeelSheet
        open={postFeelSheetOpen}
        selectedFeel={postFeel}
        onSelectFeel={setPostFeel}
        onClose={closePostFeelSheet}
        onConfirm={confirmPostFromSheet}
      />
      <RequestLocationModal
        open={gistPost.locationModalOpen}
        onClose={gistPost.closeLocationModal}
        loading={false}
        actionsDisabled={gistPost.submitting}
        errorMessage={gistPost.locationModalError}
        savedPlaces={gistPost.savedPlaces}
        savedPlacesLoading={gistPost.savedPlacesLoading}
        saveForFuture={gistPost.saveLocationForFuture}
        onSaveForFutureChange={gistPost.setSaveLocationForFuture}
        title="Where is this gist from?"
        body="Pick a saved place or share your current location. Others only see a rough area."
        onSelectSavedPlace={gistPost.selectSavedPlaceForPost}
        onUseResolvedLocation={gistPost.useResolvedLocationForPost}
        nested={false}
      />
      <RequestPostSubmitOverlay
        open={gistPost.postSubmitOverlay.open}
        phase={gistPost.postSubmitOverlay.phase}
        progressPercent={gistPost.postSubmitOverlay.progressPercent}
        label={gistPost.postSubmitOverlay.label}
        onCancel={
          gistPost.postSubmitOverlay.open && gistPost.postSubmitOverlay.phase === 'video'
            ? gistPost.cancelGistVideoUpload
            : undefined
        }
      />
    </GistMediaActionsProvider>
  );
}