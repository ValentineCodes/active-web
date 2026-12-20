import { toast } from 'sonner';

import { GIST_DRAFT_LIMITS, REQUEST_POST_VIDEO } from '@/config/index';
import { gistImagesOverPickMessage } from '@/features/gist/gist-media-cap-messages';
import { type RequestPhotoAsset } from '@/features/requests/request-media';
import {
  buildGistComposerVideoAssetFromFile,
  mapGistVideoPickerError,
  type RequestPostVideoAsset,
} from '@/features/requests/request-post-video';
import { createIdempotencyKey } from '@/lib/idempotency-key';

type GistLocalMediaEntry = {
  uri: string;
  revokeOnDispose: boolean;
};

const registry = new Map<string, GistLocalMediaEntry>();

export function createGistLocalMediaId(): string {
  return createIdempotencyKey('gist-media');
}

export function registerGistLocalMedia(uri: string, options?: { revokeOnDispose?: boolean }): string {
  const id = createGistLocalMediaId();
  registry.set(id, { uri, revokeOnDispose: options?.revokeOnDispose ?? false });
  return id;
}

export function resolveGistLocalMediaUri(localMediaId: string | null | undefined): string | null {
  if (!localMediaId) return null;
  return registry.get(localMediaId)?.uri ?? null;
}

export function gistLocalMediaPreview(
  localMediaId: string | null | undefined,
  localPreviewUri: string | null | undefined,
): string | null {
  if (localMediaId) {
    const resolved = resolveGistLocalMediaUri(localMediaId);
    if (resolved) return resolved;
  }
  if (typeof localPreviewUri === 'string' && localPreviewUri.length > 0) return localPreviewUri;
  return null;
}

export function releaseGistLocalMedia(localMediaId: string | null | undefined) {
  if (!localMediaId) return;
  const entry = registry.get(localMediaId);
  if (entry?.revokeOnDispose && entry.uri.startsWith('blob:')) {
    URL.revokeObjectURL(entry.uri);
  }
  registry.delete(localMediaId);
}

export function releaseAllGistLocalMedia() {
  for (const [id] of registry) releaseGistLocalMedia(id);
}

export function gistImageSlotsRemaining(currentImageCount: number) {
  return Math.max(0, GIST_DRAFT_LIMITS.maxImages - currentImageCount);
}

export function gistVideoSlotsRemaining(currentVideoCount: number) {
  return Math.max(0, GIST_DRAFT_LIMITS.maxVideos - currentVideoCount);
}

const GIST_IMAGE_ACCEPT =
  'image/jpeg,image/png,image/webp,image/heic,image/heif';

function gistBrowseAccept(): string {
  return `${GIST_IMAGE_ACCEPT},${REQUEST_POST_VIDEO.mimeTypes.join(',')},video/*,image/*`;
}

function photoAssetFromFile(file: File): RequestPhotoAsset {
  return {
    uri: URL.createObjectURL(file),
    mimeType: file.type || null,
    file,
  };
}

function fileExtension(file: File): string | null {
  return file.name.split('.').pop()?.toLowerCase() ?? null;
}

function isGistBrowseImageFile(file: File): boolean {
  const mime = file.type?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (mime.startsWith('video/')) return false;
  if (mime.startsWith('image/')) return true;
  const ext = fileExtension(file);
  return (
    ext === 'jpg' ||
    ext === 'jpeg' ||
    ext === 'png' ||
    ext === 'webp' ||
    ext === 'heic' ||
    ext === 'heif'
  );
}

function isGistBrowseVideoFile(file: File): boolean {
  const mime = file.type?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (mime.startsWith('image/')) return false;
  if (mime.startsWith('video/')) return true;
  const ext = fileExtension(file);
  return (
    ext === 'mp4' ||
    ext === 'mov' ||
    ext === 'qt' ||
    ext === 'webm' ||
    ext === '3gp' ||
    ext === '3g2' ||
    ext === 'm4v'
  );
}

function pickGistBrowseFiles(maxCount: number): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = gistBrowseAccept();
    input.multiple = maxCount > 1;
    input.style.display = 'none';
    document.body.appendChild(input);

    const cleanup = () => {
      input.removeEventListener('change', onChange);
      input.remove();
    };

    const onChange = () => {
      const files = input.files ? [...input.files] : [];
      cleanup();
      resolve(files);
    };

    input.addEventListener('change', onChange, { once: true });
    input.click();
  });
}

export type GistComposerBrowseMedia = {
  photos: RequestPhotoAsset[];
  videos: RequestPostVideoAsset[];
};

/** System file picker for gist images and video (same gesture as chat composer browse). */
export async function browseGistComposerMedia(
  currentImageCount: number,
  currentVideoCount: number,
): Promise<GistComposerBrowseMedia> {
  const imageSlots = gistImageSlotsRemaining(currentImageCount);
  const videoSlots = gistVideoSlotsRemaining(currentVideoCount);
  if (imageSlots <= 0 && videoSlots <= 0) {
    return { photos: [], videos: [] };
  }

  const maxPick = imageSlots + videoSlots;
  let files = await pickGistBrowseFiles(maxPick);
  if (files.length === 0) return { photos: [], videos: [] };

  if (files.length > maxPick) {
    toast.message(gistImagesOverPickMessage(maxPick));
    files = files.slice(0, maxPick);
  }

  const photos: RequestPhotoAsset[] = [];
  const videos: RequestPostVideoAsset[] = [];
  let videoErrorMessage: string | null = null;

  for (const file of files) {
    if (isGistBrowseImageFile(file)) {
      if (photos.length >= imageSlots) continue;
      photos.push(photoAssetFromFile(file));
      continue;
    }
    if (isGistBrowseVideoFile(file)) {
      if (videoSlots <= 0 || videos.length >= videoSlots) continue;
      try {
        videos.push(await buildGistComposerVideoAssetFromFile(file));
      } catch (error) {
        videoErrorMessage = mapGistVideoPickerError(error);
      }
    }
  }

  if (videos.length === 0 && videoErrorMessage && photos.length === 0) {
    toast.error(videoErrorMessage);
  } else if (videoErrorMessage && videos.length === 0 && photos.length > 0) {
    toast.message(videoErrorMessage);
  }

  return { photos, videos };
}