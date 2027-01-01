import {
  readConversationAttachmentCacheBlob,
  writeConversationAttachmentCache,
} from '@/features/requests/conversation-attachment-cache-store';
import { blobToObjectUrl, downloadSignedUrlToBlob } from '@/features/requests/conversation-attachment-download';
import { SIGNED_URL_TTL_SECONDS } from '@/features/profile/storage';
import { REQUEST_MEDIA_BUCKET } from '@/features/requests/request-media';
import { supabase } from '@/lib/supabase/client';

/** Request/gist media (project posts, gist images & video) has no auto-download toggle — this
 * just caches bytes locally so repeat views (feed scroll, reopening a gist) don't re-fetch from
 * Supabase Storage every time. */

export async function readRequestAttachmentCacheBlobUrl(storagePath: string): Promise<string | null> {
  const blob = await readConversationAttachmentCacheBlob(storagePath, 'request');
  if (!blob) return null;
  return blobToObjectUrl(blob);
}

const inFlightByPath = new Map<string, Promise<void>>();

/** Fire-and-forget: downloads once and writes to the shared attachment cache. Safe to call
 * repeatedly for the same path — a cache hit or an in-flight download short-circuits it. */
export function cacheRequestAttachmentInBackground(storagePath: string, mimeType: string): void {
  if (inFlightByPath.has(storagePath)) return;

  const run = async () => {
    const cached = await readConversationAttachmentCacheBlob(storagePath, 'request');
    if (cached) return;

    const { data, error } = await supabase.storage
      .from(REQUEST_MEDIA_BUCKET)
      .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);
    if (error || !data.signedUrl) return;

    const meta = { fileName: null, mimeType, fileSize: null };
    const blob = await downloadSignedUrlToBlob(data.signedUrl, () => {}, new AbortController().signal, meta);
    await writeConversationAttachmentCache(storagePath, blob, meta, 'request');
  };

  const promise = run()
    .catch(() => undefined)
    .finally(() => {
      inFlightByPath.delete(storagePath);
    });
  inFlightByPath.set(storagePath, promise);
}
