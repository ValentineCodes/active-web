import type { JSONContent } from '@tiptap/core';
import type { QueryClient } from '@tanstack/react-query';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';

import type { GistPostFeel } from '@/features/gist/gist-post-feel';
import { gistPlainTextFromBody } from '@/features/gist/gist-plain-text';
import { createGistOnServer } from '@/features/gist/gist-post-api';
import {
  gistLocalMediaPreview,
  releaseAllGistLocalMedia,
} from '@/features/gist/gist-local-media';
import {
  POST_SUBMIT_OVERLAY_IDLE,
  postingPhaseLabel,
  type PostSubmitOverlayModel,
} from '@/features/requests/post-submit-overlay';
import { uploadRequestPhoto, type RequestPhotoAsset } from '@/features/requests/request-media';
import {
  GIST_VIDEO_UPLOAD_CANCELLED_MESSAGE,
  uploadGistPostVideo,
  type RequestPostVideoAsset,
} from '@/features/requests/request-post-video';
import type { Position } from '@/lib/geolocation';
import { queryKeys } from '@/lib/query/keys';
import { gistPhotoBatchProgressPercent } from '@/features/gist/gist-photo-upload-progress';
import { toast } from 'sonner';

const GIST_PHOTO_UPLOAD_LABEL = 'Uploading photos';

type UploadCallbacks = {
  setPostSubmitOverlay: Dispatch<SetStateAction<PostSubmitOverlayModel>>;
  gistVideoUploadAbortRef?: MutableRefObject<AbortController | null>;
};

export type PostGistOutcome = 'posted' | 'cancelled' | 'failed';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cloneBody(body: JSONContent): JSONContent {
  return JSON.parse(JSON.stringify(body)) as JSONContent;
}

function firstHeroMedia(body: JSONContent) {
  let attachment_path: string | null = null;
  let video_path: string | null = null;
  let video_poster_path: string | null = null;
  let video_duration_ms: number | null = null;
  if (body.type !== 'doc' || !Array.isArray(body.content)) {
    return { attachment_path, video_path, video_poster_path, video_duration_ms };
  }
  for (const block of body.content) {
    if (!isRecord(block) || !isRecord(block.attrs)) continue;
    if (block.type === 'gistImage' && !attachment_path) {
      const path = block.attrs.storagePath;
      if (typeof path === 'string') attachment_path = path;
    }
  }
  for (const block of body.content) {
    if (!isRecord(block) || !isRecord(block.attrs)) continue;
    if (block.type === 'gistVideo' && !video_path) {
      const path = block.attrs.storagePath;
      if (typeof path === 'string') {
        video_path = path;
        const poster = block.attrs.posterPath;
        video_poster_path = typeof poster === 'string' ? poster : null;
        const duration = block.attrs.durationMs;
        video_duration_ms = typeof duration === 'number' ? duration : null;
      }
    }
  }
  if (attachment_path) {
    return { attachment_path, video_path: null, video_poster_path: null, video_duration_ms: null };
  }
  return { attachment_path, video_path, video_poster_path, video_duration_ms };
}

export async function postGistWithLocation({
  userId,
  title,
  body,
  feel,
  postPosition,
  locationLabel,
  authorDisplayName,
  authorAvatarPath,
  callbacks,
  queryClient,
}: {
  userId: string;
  title: string;
  body: JSONContent;
  feel: GistPostFeel;
  postPosition: Position;
  locationLabel: string;
  authorDisplayName: string | null;
  authorAvatarPath: string | null;
  callbacks: UploadCallbacks;
  queryClient: QueryClient;
}): Promise<PostGistOutcome> {
  const { setPostSubmitOverlay } = callbacks;
  const workingBody = cloneBody(body);
  const blocks = Array.isArray(workingBody.content) ? workingBody.content : [];

  try {
    let photoIndex = 0;
    let photoUploadTotal = 0;
    let videoUploaded = false;

    for (const block of blocks) {
      if (block.type !== 'gistImage' || !isRecord(block.attrs)) continue;
      const previewUri = gistLocalMediaPreview(
        typeof block.attrs.localMediaId === 'string' ? block.attrs.localMediaId : null,
        typeof block.attrs.localPreviewUri === 'string' ? block.attrs.localPreviewUri : null,
      );
      if (previewUri?.startsWith('blob:')) photoUploadTotal += 1;
    }

    for (const block of blocks) {
      if (!isRecord(block) || !isRecord(block.attrs)) continue;

      if (block.type === 'gistImage') {
        const previewUri = gistLocalMediaPreview(
          typeof block.attrs.localMediaId === 'string' ? block.attrs.localMediaId : null,
          typeof block.attrs.localPreviewUri === 'string' ? block.attrs.localPreviewUri : null,
        );
        if (!previewUri || !previewUri.startsWith('blob:')) continue;

        photoIndex += 1;
        setPostSubmitOverlay({
          open: true,
          phase: 'photo',
          progressPercent: gistPhotoBatchProgressPercent(photoIndex, photoUploadTotal, null),
          label: GIST_PHOTO_UPLOAD_LABEL,
        });

        const asset: RequestPhotoAsset = { uri: previewUri };
        const storagePath = await uploadRequestPhoto(userId, asset, (percent) => {
          setPostSubmitOverlay((prev) =>
            prev.open && prev.phase === 'photo'
              ? {
                  ...prev,
                  label: GIST_PHOTO_UPLOAD_LABEL,
                  progressPercent: gistPhotoBatchProgressPercent(
                    photoIndex,
                    photoUploadTotal,
                    percent,
                  ),
                }
              : prev,
          );
        });
        block.attrs = {
          ...block.attrs,
          storagePath,
          localMediaId: null,
          localPreviewUri: null,
        };
      }

      if (block.type === 'gistVideo' && !videoUploaded) {
        const previewUri = gistLocalMediaPreview(
          typeof block.attrs.localMediaId === 'string' ? block.attrs.localMediaId : null,
          typeof block.attrs.localPreviewUri === 'string' ? block.attrs.localPreviewUri : null,
        );
        const durationMs =
          typeof block.attrs.durationMs === 'number' ? block.attrs.durationMs : null;
        if (!previewUri || durationMs == null) continue;

        setPostSubmitOverlay({
          open: true,
          phase: 'video',
          progressPercent: null,
          label: 'Uploading video…',
        });

        const posterUri =
          typeof block.attrs.posterUri === 'string' ? block.attrs.posterUri : null;
        const videoAsset: RequestPostVideoAsset = {
          uri: previewUri,
          durationMs,
          posterUri,
        };
        const uploadAbort = new AbortController();
        if (callbacks.gistVideoUploadAbortRef) {
          callbacks.gistVideoUploadAbortRef.current = uploadAbort;
        }
        let uploaded;
        try {
          uploaded = await uploadGistPostVideo(
            userId,
            videoAsset,
            (percent) => {
              setPostSubmitOverlay((prev) =>
                prev.open && prev.phase === 'video' ? { ...prev, progressPercent: percent } : prev,
              );
            },
            {
              signal: uploadAbort.signal,
              onPhase: (phase) => {
                setPostSubmitOverlay((prev) =>
                  prev.open && prev.phase === 'video'
                    ? {
                        ...prev,
                        label:
                          phase === 'compressing' ? 'Compressing video…' : 'Uploading video…',
                        progressPercent: null,
                      }
                    : prev,
                );
              },
            },
          );
        } finally {
          if (callbacks.gistVideoUploadAbortRef?.current === uploadAbort) {
            callbacks.gistVideoUploadAbortRef.current = null;
          }
        }
        block.attrs = {
          ...block.attrs,
          storagePath: uploaded.videoPath,
          posterPath: uploaded.posterPath,
          durationMs: uploaded.durationMs,
          localMediaId: null,
          localPreviewUri: null,
          posterUri: null,
          posterLocalMediaId: null,
        };
        videoUploaded = true;
      }
    }

    workingBody.content = blocks;

    setPostSubmitOverlay({
      open: true,
      phase: 'posting',
      progressPercent: null,
      label: postingPhaseLabel('gist', false),
    });

    const hero = firstHeroMedia(workingBody);

    await createGistOnServer({
      title: title.trim(),
      body: workingBody,
      summary: gistPlainTextFromBody(workingBody),
      feel,
      latitude: postPosition.latitude,
      longitude: postPosition.longitude,
      locationLabel,
      attachmentPath: hero.attachment_path,
      videoPath: hero.video_path,
      videoPosterPath: hero.video_poster_path,
      videoDurationMs: hero.video_duration_ms,
    });

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenGistsAll }),
      queryClient.invalidateQueries({ queryKey: queryKeys.browseNearbyGistsAll }),
      queryClient.invalidateQueries({ queryKey: queryKeys.myGists }),
    ]);
    releaseAllGistLocalMedia();
    toast.success('Gist posted.');
    return 'posted';
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not post this gist.';
    if (message === GIST_VIDEO_UPLOAD_CANCELLED_MESSAGE) {
      return 'cancelled';
    }
    toast.error(
      error && typeof error === 'object' && 'message' in error
        ? String((error as { message: unknown }).message)
        : message,
    );
    return 'failed';
  } finally {
    setPostSubmitOverlay(POST_SUBMIT_OVERLAY_IDLE);
  }
}