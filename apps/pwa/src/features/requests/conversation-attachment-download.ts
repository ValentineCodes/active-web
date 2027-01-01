import {
  attachmentCacheBlobMeetsDeclaredSize,
  blobWithAttachmentMime,
} from '@/features/requests/conversation-attachment-cache-blob';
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

function logDownloadStage(stage: string, detail?: Record<string, unknown>) {
  if (import.meta.env.DEV) {
    console.info('[conversation-attachment-download]', stage, detail ?? '');
  }
}

export async function createConversationAttachmentSignedUrl(storagePath: string): Promise<string> {
  const objectPath = normalizeConversationAttachmentStoragePath(storagePath);
  const { data, error } = await supabase.storage
    .from(CONVERSATION_MEDIA_BUCKET)
    .createSignedUrl(objectPath, SIGNED_URL_TTL_SECONDS);

  if (error) throw error;
  if (!data.signedUrl) throw new Error('Download failed');
  return data.signedUrl;
}

function assertDownloadedBlobComplete(
  blob: Blob,
  meta: ConversationAttachmentCacheMeta,
  contentLengthHeader: string | null,
) {
  if (blob.size < 1) {
    throw new Error('Download failed');
  }
  if (!attachmentCacheBlobMeetsDeclaredSize(blob.size, meta.fileSize)) {
    throw new Error('Download incomplete');
  }
  const contentLength = contentLengthHeader ? Number(contentLengthHeader) : Number.NaN;
  if (Number.isFinite(contentLength) && contentLength > 0 && blob.size < contentLength) {
    throw new Error('Download incomplete');
  }
}

/** Safari often stalls or errors on XHR `responseType: 'blob'` for large videos; use fetch. */
export async function downloadSignedUrlToBlob(
  signedUrl: string,
  onProgress: (fraction: number | null) => void,
  signal: AbortSignal,
  meta: ConversationAttachmentCacheMeta,
): Promise<Blob> {
  logDownloadStage('fetch_start', { mimeType: meta.mimeType, fileSize: meta.fileSize });
  const response = await fetch(signedUrl, {
    signal,
    credentials: 'omit',
    cache: 'no-store',
  });

  if (!response.ok) {
    logDownloadStage('fetch_http_error', { status: response.status });
    throw new Error('Download failed');
  }

  const contentLengthHeader = response.headers.get('Content-Length');
  const contentLength = contentLengthHeader ? Number(contentLengthHeader) : Number.NaN;
  const body = response.body;

  if (!body || !Number.isFinite(contentLength) || contentLength <= 0) {
    onProgress(null);
    const raw = await response.blob();
    const blob = blobWithAttachmentMime(raw, meta.mimeType);
    assertDownloadedBlobComplete(blob, meta, contentLengthHeader);
    logDownloadStage('fetch_done', { size: blob.size, mode: 'blob', type: blob.type });
    onProgress(1);
    return blob;
  }

  const reader = body.getReader();
  const chunks: BlobPart[] = [];
  let loaded = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > 0) {
        chunks.push(value);
        loaded += value.byteLength;
        onProgress(Math.min(0.99, loaded / contentLength));
      }
    }
  } catch (error) {
    reader.cancel().catch(() => undefined);
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    logDownloadStage('fetch_read_error', { loaded, contentLength });
    throw error instanceof Error ? error : new Error('Download failed');
  }

  const mimeType =
    response.headers.get('Content-Type')?.split(';')[0]?.trim() || meta.mimeType || 'application/octet-stream';
  const blob = blobWithAttachmentMime(new Blob(chunks, { type: mimeType }), meta.mimeType);
  assertDownloadedBlobComplete(blob, meta, contentLengthHeader);
  logDownloadStage('fetch_done', { size: blob.size, mode: 'stream', loaded });
  onProgress(1);
  return blob;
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

export type DownloadConversationAttachmentOptions = {
  /** User-initiated download should not re-read cache (prompt only shows on cache miss). */
  skipCache?: boolean;
};

export async function downloadConversationAttachmentToBlobUrl(
  storagePath: string,
  onProgress: (fraction: number | null) => void,
  signal: AbortSignal,
  meta: ConversationAttachmentCacheMeta,
  options?: DownloadConversationAttachmentOptions,
): Promise<string> {
  if (!options?.skipCache) {
    logDownloadStage('cache_read_start', { storagePath });
    const cachedBlob = await readConversationAttachmentCacheBlob(storagePath);
    if (cachedBlob) {
      logDownloadStage('cache_hit', { size: cachedBlob.size });
      onProgress(1);
      return blobToObjectUrl(cachedBlob);
    }
    logDownloadStage('cache_miss');
  }

  const signedUrl = await createConversationAttachmentSignedUrl(storagePath);
  logDownloadStage('signed_url_ready');
  const blob = await downloadSignedUrlToBlob(signedUrl, onProgress, signal, meta);
  const blobUrl = blobToObjectUrl(blob);
  logDownloadStage('blob_url_ready', { size: blob.size });
  void writeConversationAttachmentCache(storagePath, blob, meta).catch((error) => {
    logDownloadStage('cache_write_failed', {
      message: error instanceof Error ? error.message : String(error),
    });
  });
  return blobUrl;
}
/** Keeps the sender's own bytes so sent media never needs downloading, even after a reload. */
export async function cacheSentConversationAttachment(
  storagePath: string,
  localUri: string,
  meta: ConversationAttachmentCacheMeta,
): Promise<void> {
  try {
    const blob = await (await fetch(localUri)).blob();
    await writeConversationAttachmentCache(storagePath, blob, meta);
  } catch (error) {
    logDownloadStage('sent_cache_write_failed', {
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
