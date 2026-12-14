import { env } from '@/lib/env';
import { isAbortError } from '@/lib/supabase/errors';
import { supabase } from '@/lib/supabase/client';

export type PrivateObjectUploadProgress = (fraction: number, lengthComputable: boolean) => void;

export const AVATAR_BUCKET = 'avatars';
export const CATALOGUE_BUCKET = 'catalogue';
export const SIGNED_URL_TTL_SECONDS = 60 * 60;

export const CATALOGUE_VIDEO_MAX_BYTES = 50 * 1024 * 1024;

const CATALOGUE_PHOTO_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const CATALOGUE_VIDEO_MIME = new Set(['video/mp4', 'video/quicktime']);

export function assertCataloguePhotoAsset(asset: {
  mimeType?: string | null;
  fileSize?: number | null;
}) {
  const mime = asset.mimeType ?? 'image/jpeg';
  if (!CATALOGUE_PHOTO_MIME.has(mime)) {
    throw new Error('Use a JPEG, PNG, or WebP photo for your profile.');
  }
}

export function assertCatalogueVideoAsset(asset: {
  mimeType?: string | null;
  fileSize?: number | null;
}) {
  const mime = asset.mimeType ?? 'video/mp4';
  if (!CATALOGUE_VIDEO_MIME.has(mime)) {
    throw new Error('Use an MP4 or MOV video for your profile.');
  }
  if (asset.fileSize != null && asset.fileSize > CATALOGUE_VIDEO_MAX_BYTES) {
    throw new Error('Your profile video must be 50 MB or smaller.');
  }
}

export function extensionForMime(mime: string): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'video/quicktime') return 'mov';
  if (mime === 'video/mp4') return 'mp4';
  if (mime === 'video/webm') return 'webm';
  return 'jpg';
}

export async function readUriBytes(uri: string, signal?: AbortSignal): Promise<Uint8Array> {
  const response = await fetch(uri, signal ? { signal } : undefined);
  if (!response.ok) throw new Error('The selected file could not be read.');
  const buffer = await response.arrayBuffer();
  return new Uint8Array(buffer);
}

export function contentTypeForAsset(
  asset: { mimeType?: string | null; uri: string },
  kind: 'photo' | 'video',
): string {
  const declared = asset.mimeType?.split(';')[0]?.trim().toLowerCase();
  const extension = asset.uri.split('?')[0]?.split('.').pop()?.toLowerCase();
  if (
    (declared === 'image/heic' || declared === 'image/heif') &&
    (extension === 'jpg' || extension === 'jpeg')
  ) {
    return 'image/jpeg';
  }
  if (declared && declared !== 'application/octet-stream') return declared;
  if (kind === 'photo') {
    if (extension === 'png') return 'image/png';
    if (extension === 'webp') return 'image/webp';
    if (extension === 'heic') return 'image/heic';
    if (extension === 'heif') return 'image/heif';
    return 'image/jpeg';
  }
  if (extension === 'mov' || extension === 'qt') return 'video/quicktime';
  if (extension === 'webm') return 'video/webm';
  if (extension === '3gp') return 'video/3gpp';
  if (extension === '3g2') return 'video/3gpp2';
  return 'video/mp4';
}

async function storageUploadAuthHeaders(): Promise<Record<string, string>> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) {
    throw new Error('Sign in to upload media.');
  }
  return {
    Authorization: `Bearer ${data.session.access_token}`,
    apikey: env.supabaseAnonKey,
  };
}

async function uploadPrivateObjectViaFetch(
  bucket: string,
  path: string,
  bytes: Uint8Array | Blob,
  contentType: string,
  options: { upsert: boolean; signal: AbortSignal },
) {
  const authHeaders = await storageUploadAuthHeaders();
  const cleanPath = path.replace(/^\/+/, '');
  const url = `${env.supabaseUrl}/storage/v1/object/${bucket}/${cleanPath}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      ...authHeaders,
      'content-type': contentType,
      'cache-control': 'max-age=3600',
      'x-upsert': String(options.upsert),
    },
    body:
      bytes instanceof Blob ? bytes : new Uint8Array(bytes),
    signal: options.signal,
  }).catch((error) => {
    if (isAbortError(error)) {
      throw new DOMException('Upload aborted.', 'AbortError');
    }
    throw error;
  });
  if (!response.ok) {
    let message = 'Upload failed.';
    try {
      const payload = (await response.json()) as { message?: string; error?: string };
      message = payload.message ?? payload.error ?? message;
    } catch {
      // non-json error body
    }
    throw new Error(message);
  }
}

export async function uploadPrivateObject(
  bucket: string,
  path: string,
  bytes: Uint8Array | Blob,
  contentType: string,
  onProgress?: PrivateObjectUploadProgress,
  options?: { upsert?: boolean; signal?: AbortSignal },
) {
  onProgress?.(0, true);
  const upsert = options?.upsert ?? true;
  if (options?.signal?.aborted) {
    throw new DOMException('Upload aborted.', 'AbortError');
  }
  if (options?.signal) {
    await uploadPrivateObjectViaFetch(bucket, path, bytes, contentType, {
      upsert,
      signal: options.signal,
    });
  } else {
    const { error } = await supabase.storage.from(bucket).upload(path, bytes, {
      contentType,
      upsert,
    });
    if (error) throw error;
  }
  onProgress?.(1, true);
}

export async function removePrivateObject(bucket: string, path: string) {
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) throw error;
}
