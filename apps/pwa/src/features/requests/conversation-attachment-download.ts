import { normalizeConversationAttachmentStoragePath } from '@/features/requests/conversation-attachment-storage-path';
import { CONVERSATION_MEDIA_BUCKET } from '@/features/requests/conversation-media';
import { SIGNED_URL_TTL_SECONDS } from '@/features/profile/storage';
import {
  readConversationAttachmentCacheBlob,
  writeConversationAttachmentCache,
  type ConversationAttachmentCacheMeta,
} from '@/features/requests/conversation-attachment-cache-store';
import { supabase } from '@/lib/supabase/client';

export type { ConversationAttachmentCacheMeta };

export async function createConversationAttachmentSignedUrl(storagePath: string): Promise<string> {
  const objectPath = normalizeConversationAttachmentStoragePath(storagePath);
  const { data, error } = await supabase.storage
    .from(CONVERSATION_MEDIA_BUCKET)
    .createSignedUrl(objectPath, SIGNED_URL_TTL_SECONDS);

  if (error) throw error;
  return data.signedUrl;
}

export function downloadSignedUrlToBlob(
  signedUrl: string,
  onProgress: (fraction: number | null) => void,
  signal: AbortSignal,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', signedUrl);
    xhr.responseType = 'blob';

    const cleanup = () => signal.removeEventListener('abort', onAbort);
    const onAbort = () => {
      xhr.abort();
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort);

    xhr.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(event.loaded / event.total);
      } else {
        onProgress(null);
      }
    };

    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(1);
        resolve(xhr.response);
        return;
      }
      reject(new Error('Download failed'));
    };

    xhr.onerror = () => {
      cleanup();
      reject(new Error('Download failed'));
    };

    xhr.send();
  });
}

export function blobToObjectUrl(blob: Blob): string {
  return URL.createObjectURL(blob);
}

/** Returns an object URL for a cached blob when present. */
export async function readConversationAttachmentCacheBlobUrl(
  storagePath: string,
): Promise<string | null> {
  const blob = await readConversationAttachmentCacheBlob(storagePath);
  if (!blob) return null;
  return blobToObjectUrl(blob);
}

export async function downloadConversationAttachmentToBlobUrl(
  storagePath: string,
  onProgress: (fraction: number | null) => void,
  signal: AbortSignal,
  meta: ConversationAttachmentCacheMeta,
): Promise<string> {
  const cachedBlob = await readConversationAttachmentCacheBlob(storagePath);
  if (cachedBlob) {
    onProgress(1);
    return blobToObjectUrl(cachedBlob);
  }

  const signedUrl = await createConversationAttachmentSignedUrl(storagePath);
  const blob = await downloadSignedUrlToBlob(signedUrl, onProgress, signal);
  await writeConversationAttachmentCache(storagePath, blob, meta);
  const displayBlob = await readConversationAttachmentCacheBlob(storagePath);
  if (displayBlob) {
    return blobToObjectUrl(displayBlob);
  }
  return blobToObjectUrl(blob);
}