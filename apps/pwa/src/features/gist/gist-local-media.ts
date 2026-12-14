import { toast } from 'sonner';

import { GIST_DRAFT_LIMITS } from '@/config/index';
import { gistImagesOverPickMessage } from '@/features/gist/gist-media-cap-messages';
import { pickRequestPhotos, type RequestPhotoAsset } from '@/features/requests/request-media';
import {
  chooseGistVideosFromLibrary,
  type RequestPostVideoAsset,
} from '@/features/requests/request-post-video';

type GistLocalMediaEntry = {
  uri: string;
  revokeOnDispose: boolean;
};

const registry = new Map<string, GistLocalMediaEntry>();

export function createGistLocalMediaId(): string {
  try {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // randomUUID throws outside a secure context (e.g. http LAN dev hosts).
  }
  return `gist-media-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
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

/** Library picker — multiple selection capped to remaining gist slots (up to {@link GIST_DRAFT_LIMITS.maxImages}). */
export async function pickGistPhotosFromLibrary(currentImageCount: number): Promise<RequestPhotoAsset[]> {
  const slotsLeft = gistImageSlotsRemaining(currentImageCount);
  if (slotsLeft <= 0) return [];
  return pickRequestPhotos(slotsLeft, {
    maxPerPick: GIST_DRAFT_LIMITS.maxImages,
    rejectOverSelection: true,
    onSelectionOverCap: (_selectedCount, allowedCount) => {
      toast.message(gistImagesOverPickMessage(allowedCount));
    },
  });
}

/** Library picker — `multiple` when more than one video slot remains. */
export async function pickGistVideosFromLibrary(
  currentVideoCount: number,
): Promise<RequestPostVideoAsset[]> {
  const slotsLeft = gistVideoSlotsRemaining(currentVideoCount);
  if (slotsLeft <= 0) return [];
  return chooseGistVideosFromLibrary(slotsLeft);
}