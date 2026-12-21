'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { toast } from 'sonner';

import {
  gistImageAtCapMessage,
  gistVideoAtCapMessage,
} from '@/features/gist/gist-media-cap-messages';
import { GIST_DRAFT_LIMITS } from '@/config/index';
import { countGistMedia } from '@/features/gist/document-schema';
import {
  deleteGistBlockAt,
  insertGistMediaBlocks,
  updateGistImageAt,
  updateGistVideoAt,
} from '@/features/gist/gist-editor-commands';
import { focusGistEditorAfterPicker } from '@/features/gist/gist-editor-focus';
import {
  browseGistComposerMedia,
  gistImageSlotsRemaining,
  gistVideoSlotsRemaining,
  registerGistLocalMedia,
  releaseGistLocalMedia,
} from '@/features/gist/gist-local-media';
import { chooseRequestPhotoFromLibrary } from '@/features/requests/request-media';
import {
  captureVideoPosterUri,
  chooseGistVideoFromLibrary,
} from '@/features/requests/request-post-video';
import { GistEditorLinkSheet } from '@/components/gist/GistEditorLinkSheet';
import { useGistEditorLinkSheet } from '@/features/gist/gist-editor-link';
import { useGistFloatingToolbarBottomPx } from '@/features/gist/gist-floating-toolbar-layout';
import { IconButton } from '@/components/ui/IconButton';
import { cn } from '@/lib/cn';

export function useGistMediaInsertHandlers(
  editor: Editor | null,
  scrollRootRef: RefObject<HTMLElement | null>,
  toolbarRef: RefObject<HTMLElement | null>,
) {
  const scrollRoot = () => scrollRootRef.current;

  const deleteAt = useCallback(
    (pos: number) => {
      if (!editor) return;
      const localMediaId = deleteGistBlockAt(editor, pos);
      if (localMediaId) releaseGistLocalMedia(localMediaId);
      focusGistEditorAfterPicker(editor, scrollRoot(), toolbarRef.current);
    },
    [editor, scrollRootRef, toolbarRef],
  );

  const insertImageUris = useCallback(
    (uris: string[]) => {
      if (!editor || uris.length === 0) return;
      const currentImages = countGistMedia(editor.getJSON()).images;
      const room = gistImageSlotsRemaining(currentImages);
      if (room <= 0) {
        toast.message(gistImageAtCapMessage());
        return;
      }
      const accepted = uris.slice(0, room);
      if (uris.length > room) {
        toast.message(`Only ${room} more image${room === 1 ? '' : 's'} fit in this gist.`);
      }
      insertGistMediaBlocks(
        editor,
        accepted.map((uri) => {
          const localMediaId = registerGistLocalMedia(uri);
          return {
            type: 'gistImage' as const,
            attrs: {
              localMediaId,
              localPreviewUri: uri,
              alt: null,
              storagePath: null,
              isCover: false,
            },
          };
        }),
      );
      focusGistEditorAfterPicker(editor, scrollRoot(), toolbarRef.current);
    },
    [editor, scrollRootRef, toolbarRef],
  );

  const insertVideoAssets = useCallback(
    async (assets: { uri: string; posterUri?: string | null; durationMs: number }[]) => {
      if (!editor || assets.length === 0) return;
      const currentVideos = countGistMedia(editor.getJSON()).videos;
      const room = gistVideoSlotsRemaining(currentVideos);
      if (room <= 0) {
        toast.message(gistVideoAtCapMessage());
        return;
      }
      const accepted = assets
        .filter(
          (asset) =>
            asset.durationMs > 0 && asset.durationMs <= GIST_DRAFT_LIMITS.maxVideoDurationMs,
        )
        .slice(0, room);
      if (accepted.length < assets.length) {
        toast.message(`Only ${room} more video${room === 1 ? '' : 's'} fit in this gist.`);
      }
      if (accepted.length === 0 && assets.length > 0) return;
      try {
        const blocks: Array<{
          type: 'gistVideo';
          attrs: {
            localMediaId: string | null;
            localPreviewUri: string | null;
            posterUri: string | null;
            posterLocalMediaId: string | null;
            durationMs: number | null;
            storagePath: string | null;
            posterPath: string | null;
            isCover: boolean;
          };
        }> = [];
        for (const asset of accepted) {
          const posterUri = asset.posterUri ?? (await captureVideoPosterUri(asset.uri));
          const localMediaId = registerGistLocalMedia(asset.uri);
          const posterLocalMediaId = posterUri ? registerGistLocalMedia(posterUri) : null;
          blocks.push({
            type: 'gistVideo',
            attrs: {
              localMediaId,
              localPreviewUri: asset.uri,
              posterUri,
              posterLocalMediaId,
              durationMs: asset.durationMs,
              storagePath: null,
              posterPath: null,
              isCover: false,
            },
          });
        }
        if (blocks.length === 0) return;
        insertGistMediaBlocks(editor, blocks);
        focusGistEditorAfterPicker(editor, scrollRoot(), toolbarRef.current);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not add video.');
      }
    },
    [editor, scrollRootRef, toolbarRef],
  );

  const beginReplaceImage = useCallback(
    async (pos: number) => {
      if (!editor) return;
      const asset = await chooseRequestPhotoFromLibrary();
      if (!asset) return;
      const localMediaId = registerGistLocalMedia(asset.uri);
      updateGistImageAt(editor, pos, {
        localMediaId,
        localPreviewUri: asset.uri,
        storagePath: null,
        isCover: false,
      });
      focusGistEditorAfterPicker(editor, scrollRoot(), toolbarRef.current);
    },
    [editor, scrollRootRef, toolbarRef],
  );

  const beginReplaceVideo = useCallback(
    async (pos: number) => {
      if (!editor) return;
      try {
        const asset = await chooseGistVideoFromLibrary();
        if (!asset) return;
        const posterUri = asset.posterUri ?? (await captureVideoPosterUri(asset.uri));
        const localMediaId = registerGistLocalMedia(asset.uri);
        const posterLocalMediaId = posterUri ? registerGistLocalMedia(posterUri) : null;
        updateGistVideoAt(editor, pos, {
          localMediaId,
          localPreviewUri: asset.uri,
          posterUri,
          posterLocalMediaId,
          durationMs: asset.durationMs,
          storagePath: null,
          posterPath: null,
          isCover: false,
        });
        focusGistEditorAfterPicker(editor, scrollRoot(), toolbarRef.current);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not replace video.');
      }
    },
    [editor, scrollRootRef, toolbarRef],
  );

  const browseGistMedia = useCallback(async () => {
    if (!editor) return;
    const media = countGistMedia(editor.getJSON());
    const imageSlots = gistImageSlotsRemaining(media.images);
    const videoSlots = gistVideoSlotsRemaining(media.videos);
    if (imageSlots <= 0 && videoSlots <= 0) {
      toast.message(gistImageAtCapMessage());
      return;
    }
    try {
      const { photos, videos } = await browseGistComposerMedia(media.images, media.videos);
      if (photos.length > 0) insertImageUris(photos.map((asset) => asset.uri));
      if (videos.length > 0) {
        await insertVideoAssets(
          videos.map((asset) => ({
            uri: asset.uri,
            posterUri: asset.posterUri,
            durationMs: asset.durationMs,
          })),
        );
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not add the selected media.');
    }
  }, [editor, insertImageUris, insertVideoAssets]);

  return {
    beginReplaceImage,
    beginReplaceVideo,
    deleteAt,
    browseGistMedia,
  };
}

const GIST_FLOATING_TOOLBAR_ICON_SIZE = 32;

export function GistComposerFloatingToolbar({
  editor,
  toolbarRef,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onBrowseMedia,
}: {
  editor: Editor | null;
  toolbarRef: RefObject<HTMLDivElement | null>;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onBrowseMedia: () => void;
}) {
  const bottomOffset = useGistFloatingToolbarBottomPx();
  const linkSheet = useGistEditorLinkSheet(editor);
  const formatScrollRef = useRef<HTMLDivElement>(null);
  const boldAnchorRef = useRef<HTMLSpanElement>(null);
  const formatState = useEditorState({
    editor,
    selector: ({ editor: active }) => {
      if (!active) {
        return {
          canFormat: false,
          hasTextSelection: false,
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          link: false,
        };
      }
      const hasTextSelection = !active.state.selection.empty;
      const onLinkMark = active.isActive('link');
      const canFormat =
        active.isFocused || (hasTextSelection && active.isEditable);
      const canLink =
        active.isEditable && (active.isFocused || hasTextSelection || onLinkMark);
      return {
        canFormat,
        canLink,
        hasTextSelection,
        bold: active.isActive('bold'),
        italic: active.isActive('italic'),
        underline: active.isActive('underline'),
        strike: active.isActive('strike'),
        link: onLinkMark,
      };
    },
  });
  const canFormat = formatState?.canFormat ?? false;
  const canLink = formatState?.canLink ?? false;

  useLayoutEffect(() => {
    if (!formatState?.hasTextSelection) return;
    const row = formatScrollRef.current;
    const anchor = boldAnchorRef.current;
    if (!row || !anchor) return;
    const rowRect = row.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();
    if (anchorRect.left >= rowRect.left && anchorRect.right <= rowRect.right) return;
    anchor.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
  }, [formatState?.hasTextSelection, formatState?.bold, formatState?.italic, formatState?.underline, formatState?.strike]);

  return (
    <>
      <div
        ref={toolbarRef}
        data-gist-skip-focus=""
        className="gist-floating-toolbar-anchor pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4"
        style={{ bottom: bottomOffset }}
      >
        <div
          className={cn(
            'gist-floating-toolbar-inner pointer-events-auto w-[90%] max-w-lg overflow-hidden',
            'rounded-full border border-hairline bg-elevated shadow-lg',
          )}
        >
          <div
            ref={formatScrollRef}
            className="gist-floating-toolbar-scroll flex flex-row flex-nowrap items-center gap-4 px-4 py-1"
          >
            <IconButton
              icon="undo-outline"
              iconSize={GIST_FLOATING_TOOLBAR_ICON_SIZE}
              accessibilityLabel="Undo"
              disabled={!canUndo}
              onClick={onUndo}
            />
            <IconButton
              icon="redo-outline"
              iconSize={GIST_FLOATING_TOOLBAR_ICON_SIZE}
              accessibilityLabel="Redo"
              disabled={!canRedo}
              onClick={onRedo}
            />
            <IconButton
              icon="attach-outline"
              iconSize={GIST_FLOATING_TOOLBAR_ICON_SIZE}
              iconClassName="rotate-45"
              accessibilityLabel="Add photo or video"
              onClick={onBrowseMedia}
            />
            <span ref={boldAnchorRef} className="inline-flex shrink-0">
              <IconButton
                icon="bold-outline"
                iconSize={GIST_FLOATING_TOOLBAR_ICON_SIZE}
                variant={formatState?.bold ? 'brand' : 'ghost'}
                accessibilityLabel="Bold"
                disabled={!canFormat}
                preventFocusOnPointerDown
                onClick={() => editor?.chain().focus().toggleBold().run()}
              />
            </span>
            <IconButton
              icon="italic-outline"
              iconSize={GIST_FLOATING_TOOLBAR_ICON_SIZE}
              variant={formatState?.italic ? 'brand' : 'ghost'}
              accessibilityLabel="Italic"
              disabled={!canFormat}
              preventFocusOnPointerDown
              onClick={() => editor?.chain().focus().toggleItalic().run()}
            />
            <IconButton
              icon="underline-outline"
              iconSize={GIST_FLOATING_TOOLBAR_ICON_SIZE}
              variant={formatState?.underline ? 'brand' : 'ghost'}
              accessibilityLabel="Underline"
              disabled={!canFormat}
              preventFocusOnPointerDown
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
            />
            <IconButton
              icon="strikethrough-outline"
              iconSize={GIST_FLOATING_TOOLBAR_ICON_SIZE}
              variant={formatState?.strike ? 'brand' : 'ghost'}
              accessibilityLabel="Strikethrough"
              disabled={!canFormat}
              preventFocusOnPointerDown
              onClick={() => editor?.chain().focus().toggleStrike().run()}
            />
            <IconButton
              icon="link-outline"
              iconSize={GIST_FLOATING_TOOLBAR_ICON_SIZE}
              accessibilityLabel="Link"
              disabled={!canLink}
              preventFocusOnPointerDown
              onClick={linkSheet.openSheet}
            />
          </div>
        </div>
      </div>
      <GistEditorLinkSheet
        open={linkSheet.open}
        url={linkSheet.url}
        name={linkSheet.name}
        urlInputRef={linkSheet.urlInputRef}
        canApply={linkSheet.canApply}
        canRemove={linkSheet.showRemove}
        onUrlChange={linkSheet.setUrl}
        onNameChange={linkSheet.setName}
        onCancel={linkSheet.cancel}
        onApply={linkSheet.apply}
        onRemove={linkSheet.remove}
        onClearName={() => linkSheet.setName('')}
      />
    </>
  );
}