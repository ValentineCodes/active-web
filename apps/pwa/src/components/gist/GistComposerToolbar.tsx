'use client';

import type { Editor } from '@tiptap/core';
import { useCallback, useState, type RefObject } from 'react';
import { toast } from 'sonner';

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
  gistImageSlotsRemaining,
  gistVideoSlotsRemaining,
  pickGistPhotosFromLibrary,
  pickGistVideosFromLibrary,
  registerGistLocalMedia,
  releaseGistLocalMedia,
} from '@/features/gist/gist-local-media';
import { chooseRequestPhotoFromLibrary, takeRequestPhoto } from '@/features/requests/request-media';
import {
  canUseLivePostVideoRecorder,
  captureVideoPosterUri,
  chooseGistVideoFromLibrary,
  recordGistVideoFromCamera,
} from '@/features/requests/request-post-video';
import { useGistFloatingToolbarBottomPx } from '@/features/gist/gist-floating-toolbar-layout';
import { IconButton } from '@/components/ui/IconButton';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons, type IonIconName } from '@/components/ui/ion-icons';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

function GistMediaSourceRow({
  label,
  icon,
  onClick,
}: {
  label: string;
  icon: IonIconName;
  onClick: () => void;
}) {
  const colors = useColors();
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full flex-row items-center gap-4 rounded-2xl py-3 text-left active:opacity-80"
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-active-soft">
        <IonIcon icon={ionIcons[icon]} size={22} color={colors.active} />
      </span>
      <span className="text-base font-semibold text-ink">{label}</span>
    </button>
  );
}

function GistMediaSourceSheet({
  open,
  onClose,
  onTakePhoto,
  onTakeVideo,
  onChoosePhotos,
  onChooseVideos,
}: {
  open: boolean;
  onClose: () => void;
  onTakePhoto: () => void;
  onTakeVideo: () => void;
  onChoosePhotos: () => void;
  onChooseVideos: () => void;
}) {
  const run = (action: () => void) => {
    onClose();
    action();
  };

  return (
    <VaulSheet open={open} onClose={onClose} elevated>
      <div className="relative flex flex-col gap-1 pb-2">
        <div className="absolute right-0 top-0">
          <IconButton icon="close" accessibilityLabel="Close" onClick={onClose} size={36} iconSize={22} />
        </div>
        <h2 className="pr-10 text-xl font-bold text-ink">Add media</h2>
        <p className="mb-2 text-sm text-muted">Take a photo or video, or choose from your library.</p>
        <GistMediaSourceRow icon="camera-outline" label="Take photo" onClick={() => run(onTakePhoto)} />
        <GistMediaSourceRow icon="videocam-outline" label="Take video" onClick={() => run(onTakeVideo)} />
        <p className="pt-2 text-sm font-medium text-muted">From library</p>
        <GistMediaSourceRow
          icon="images-outline"
          label="Choose photos"
          onClick={() => run(onChoosePhotos)}
        />
        <GistMediaSourceRow
          icon="play-circle-outline"
          label="Choose videos"
          onClick={() => run(onChooseVideos)}
        />
      </div>
    </VaulSheet>
  );
}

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
        toast.message(`You can add up to ${GIST_DRAFT_LIMITS.maxImages} images.`);
        return;
      }
      const accepted = uris.slice(0, room);
      if (accepted.length < uris.length) {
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
        toast.message(`You can add up to ${GIST_DRAFT_LIMITS.maxVideos} videos.`);
        return;
      }
      const accepted = assets.slice(0, room);
      if (accepted.length < assets.length) {
        toast.message(`Only ${room} more video${room === 1 ? '' : 's'} fit in this gist.`);
      }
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
        });
        focusGistEditorAfterPicker(editor, scrollRoot(), toolbarRef.current);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not replace video.');
      }
    },
    [editor, scrollRootRef, toolbarRef],
  );

  const pickImageFromLibrary = useCallback(async () => {
    if (!editor) return;
    const currentImages = countGistMedia(editor.getJSON()).images;
    const assets = await pickGistPhotosFromLibrary(currentImages);
    if (assets.length === 0) return;
    insertImageUris(assets.map((asset) => asset.uri));
  }, [editor, insertImageUris]);

  const pickImageFromCamera = useCallback(async () => {
    const asset = await takeRequestPhoto();
    if (!asset) return;
    insertImageUris([asset.uri]);
  }, [insertImageUris]);

  const pickVideoFromLibrary = useCallback(async () => {
    if (!editor) return;
    const currentVideos = countGistMedia(editor.getJSON()).videos;
    const assets = await pickGistVideosFromLibrary(currentVideos);
    if (assets.length === 0) {
      if (gistVideoSlotsRemaining(currentVideos) > 0) {
        toast.error('Could not add the selected videos.');
      }
      return;
    }
    await insertVideoAssets(assets);
  }, [editor, insertVideoAssets]);

  const pickVideoFromCamera = useCallback(async () => {
    const asset = await recordGistVideoFromCamera();
    if (!asset) return;
    await insertVideoAssets([asset]);
  }, [insertVideoAssets]);

  return {
    beginReplaceImage,
    beginReplaceVideo,
    deleteAt,
    pickImageFromLibrary,
    pickImageFromCamera,
    pickVideoFromLibrary,
    pickVideoFromCamera,
    canRecordVideo: canUseLivePostVideoRecorder(),
  };
}

export function GistComposerFloatingToolbar({
  toolbarRef,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onTakePhoto,
  onTakeVideo,
  onChoosePhotos,
  onChooseVideos,
}: {
  toolbarRef: RefObject<HTMLDivElement | null>;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onTakePhoto: () => void;
  onTakeVideo: () => void;
  onChoosePhotos: () => void;
  onChooseVideos: () => void;
}) {
  const bottomOffset = useGistFloatingToolbarBottomPx();
  const [mediaSheetOpen, setMediaSheetOpen] = useState(false);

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
            'gist-floating-toolbar-inner pointer-events-auto flex w-[90%] max-w-lg flex-row items-center justify-center gap-4',
            'rounded-full border border-hairline bg-elevated px-4 py-1 shadow-lg',
          )}
        >
          <IconButton
            icon="undo-outline"
            iconSize={32}
            accessibilityLabel="Undo"
            disabled={!canUndo}
            onClick={onUndo}
          />
          <IconButton
            icon="redo-outline"
            iconSize={32}
            accessibilityLabel="Redo"
            disabled={!canRedo}
            onClick={onRedo}
          />
          <IconButton
            icon="attach-outline"
            iconSize={32}
            iconClassName="rotate-45"
            accessibilityLabel="Add photo or video"
            onClick={() => setMediaSheetOpen(true)}
          />
        </div>
      </div>
      <GistMediaSourceSheet
        open={mediaSheetOpen}
        onClose={() => setMediaSheetOpen(false)}
        onTakePhoto={onTakePhoto}
        onTakeVideo={onTakeVideo}
        onChoosePhotos={onChoosePhotos}
        onChooseVideos={onChooseVideos}
      />
    </>
  );
}