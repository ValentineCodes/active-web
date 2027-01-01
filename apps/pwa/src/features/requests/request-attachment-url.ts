'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import {
  cacheRequestAttachmentInBackground,
  readRequestAttachmentCacheBlobUrl,
} from '@/features/requests/request-attachment-download';
import { REQUEST_MEDIA_BUCKET } from '@/features/requests/request-media';
import { SIGNED_URL_TTL_SECONDS } from '@/features/profile/storage';
import { queryKeys } from '@/lib/query/keys';
import { supabase } from '@/lib/supabase/client';

export function useRequestAttachmentUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.requestAttachmentUrl(path ?? ''),
    enabled: Boolean(path),
    staleTime: (SIGNED_URL_TTL_SECONDS - 300) * 1000,
    gcTime: SIGNED_URL_TTL_SECONDS * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from(REQUEST_MEDIA_BUCKET)
        .createSignedUrl(path as string, SIGNED_URL_TTL_SECONDS);

      if (error) throw error;
      /** Opportunistically cache the bytes so reopening this image/video (MediaViewer) doesn't
       * re-fetch from Storage every time. */
      cacheRequestAttachmentInBackground(path as string, '');
      return data.signedUrl;
    },
  });
}

/** Cache-first: returns a local blob URL immediately when this path was already downloaded
 * (e.g. by a prior `useRequestAttachmentUrl` view), so reopening it needs no network round trip. */
export function useRequestAttachmentCachedUri(path: string | null | undefined): string | null {
  const [cachedUri, setCachedUri] = useState<string | null>(null);

  useEffect(() => {
    if (!path) {
      setCachedUri(null);
      return;
    }
    let cancelled = false;
    setCachedUri(null);
    void readRequestAttachmentCacheBlobUrl(path).then((url) => {
      if (cancelled) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      setCachedUri(url);
    });
    return () => {
      cancelled = true;
    };
  }, [path]);

  useEffect(() => {
    return () => {
      if (cachedUri) URL.revokeObjectURL(cachedUri);
    };
  }, [cachedUri]);

  return cachedUri;
}
