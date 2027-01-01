'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useChatAttachmentAutoDownloadPreference } from '@/features/requests/chat-attachment-auto-download-preference';
import {
  downloadConversationAttachmentToBlobUrl,
  readConversationAttachmentCacheBlobUrl,
  type ConversationAttachmentCacheMeta,
} from '@/features/requests/conversation-attachment-download';
import { useConversationAttachmentUrl } from '@/features/requests/conversation-attachment-url';
import type { RequestMessageAttachment } from '@/features/requests/conversation-message-model';
import { resolveAttachmentLocalPreviewUri } from '@/features/requests/conversation-outgoing-attachment-local-preview';

export type ConversationAttachmentAccessPhase =
  | 'local'
  | 'auto_loading'
  | 'auto_error'
  | 'prompt'
  | 'downloading'
  | 'ready'
  | 'failed';

function attachmentNeedsManualDownload(
  attachment: RequestMessageAttachment,
  autoDownload: boolean,
): boolean {
  if (autoDownload) return false;
  if (attachment.storagePath.length === 0) return false;
  // A local preview means this device sent it, so there is nothing to download.
  return !resolveAttachmentLocalPreviewUri(attachment);
}

function attachmentCacheMeta(attachment: RequestMessageAttachment): ConversationAttachmentCacheMeta {
  return {
    fileName: attachment.fileName,
    mimeType: attachment.mimeType,
    fileSize: attachment.fileSize,
  };
}

function revokeBlobUrl(url: string | null | undefined) {
  if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
}

export function useConversationAttachmentAccess(attachment: RequestMessageAttachment) {
  const [autoDownload] = useChatAttachmentAutoDownloadPreference();
  const hasStorage = attachment.storagePath.length > 0;
  const manualRequired = attachmentNeedsManualDownload(attachment, autoDownload);
  const localPreviewUri = resolveAttachmentLocalPreviewUri(attachment);
  const cacheMeta = useMemo(
    () => attachmentCacheMeta(attachment),
    [attachment.fileName, attachment.fileSize, attachment.mimeType],
  );

  const [persistedUri, setPersistedUri] = useState<string | null>(null);
  const [cacheReady, setCacheReady] = useState(() => !hasStorage || Boolean(localPreviewUri));
  const [phase, setPhase] = useState<'idle' | 'downloading' | 'ready' | 'failed'>('idle');
  const [progress, setProgress] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const persistedUriRef = useRef<string | null>(null);
  persistedUriRef.current = persistedUri;

  useEffect(() => {
    if (!hasStorage || localPreviewUri) {
      setCacheReady(true);
      return;
    }

    let cancelled = false;
    setCacheReady(false);
    setPersistedUri((previous) => {
      revokeBlobUrl(previous);
      return null;
    });
    setPhase('idle');

    void readConversationAttachmentCacheBlobUrl(attachment.storagePath)
      .then((url) => {
        if (cancelled) {
          revokeBlobUrl(url);
          return;
        }
        if (url) setPersistedUri(url);
        setCacheReady(true);
      })
      .catch(() => {
        if (!cancelled) setCacheReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, [attachment.storagePath, hasStorage, localPreviewUri]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      revokeBlobUrl(persistedUriRef.current);
    };
  }, []);

  useEffect(() => {
    if (!manualRequired) {
      abortRef.current?.abort();
      setPhase('idle');
      setProgress(null);
    }
  }, [manualRequired]);

  const backgroundCacheRef = useRef<string | null>(null);

  useEffect(() => {
    if (manualRequired || !hasStorage || localPreviewUri || persistedUri) return;
    if (backgroundCacheRef.current === attachment.storagePath) return;
    backgroundCacheRef.current = attachment.storagePath;

    let cancelled = false;
    const controller = new AbortController();

    /** Auto-download only streams a signed URL for display; cache the bytes too so toggling
     * auto-download off later doesn't require a full redownload. */
    void downloadConversationAttachmentToBlobUrl(
      attachment.storagePath,
      () => {},
      controller.signal,
      cacheMeta,
    )
      .then((blobUrl) => {
        if (!cancelled) revokeBlobUrl(blobUrl);
      })
      .catch(() => {
        if (!cancelled) backgroundCacheRef.current = null;
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [manualRequired, hasStorage, localPreviewUri, persistedUri, attachment.storagePath, cacheMeta]);

  const readyUri = persistedUri;

  const startDownload = useCallback(() => {
    if (!hasStorage) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase('downloading');
    setProgress(0);

    void downloadConversationAttachmentToBlobUrl(
      attachment.storagePath,
      setProgress,
      controller.signal,
      cacheMeta,
      { skipCache: true },
    )
      .then((blobUrl) => {
        if (controller.signal.aborted) {
          revokeBlobUrl(blobUrl);
          return;
        }
        setPersistedUri((previous) => {
          revokeBlobUrl(previous);
          return blobUrl;
        });
        setProgress(null);
        setPhase('ready');
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          setPhase('idle');
          setProgress(null);
          return;
        }
        setProgress(null);
        setPhase('failed');
      });
  }, [attachment.storagePath, cacheMeta, hasStorage]);

  const cancelDownload = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase('idle');
    setProgress(null);
  }, []);

  const retryDownload = useCallback(() => {
    startDownload();
  }, [startDownload]);

  const signedUrl = useConversationAttachmentUrl(
    !manualRequired && hasStorage && cacheReady && !persistedUri && !localPreviewUri
      ? attachment.storagePath
      : null,
  );

  const sharedActions = {
    startDownload,
    cancelDownload,
    retryDownload,
    progress: phase === 'downloading' ? progress : null,
    manualRequired,
  };

  if (localPreviewUri) {
    return {
      accessPhase: 'local' as const,
      displayUri: localPreviewUri,
      openUri: localPreviewUri,
      ...sharedActions,
    };
  }

  if (!hasStorage) {
    return {
      accessPhase: 'auto_loading' as const,
      displayUri: null,
      openUri: null,
      progress: null,
      manualRequired: false,
      startDownload,
      cancelDownload,
      retryDownload,
    };
  }

  if (!cacheReady) {
    return {
      accessPhase: 'auto_loading' as const,
      displayUri: null,
      openUri: null,
      progress: null,
      manualRequired,
      startDownload,
      cancelDownload,
      retryDownload,
    };
  }

  if (readyUri) {
    return {
      accessPhase: 'ready' as const,
      displayUri: readyUri,
      openUri: readyUri,
      ...sharedActions,
    };
  }

  if (manualRequired) {
    const accessPhase: ConversationAttachmentAccessPhase =
      phase === 'downloading' ? 'downloading' : phase === 'failed' ? 'failed' : 'prompt';

    return {
      accessPhase,
      displayUri: null,
      openUri: null,
      ...sharedActions,
    };
  }

  if (signedUrl.isPending && !signedUrl.data) {
    return {
      accessPhase: 'auto_loading' as const,
      displayUri: null,
      openUri: null,
      progress: null,
      manualRequired: false,
      startDownload,
      cancelDownload,
      retryDownload,
    };
  }

  if (!signedUrl.data) {
    return {
      accessPhase: 'auto_error' as const,
      displayUri: null,
      openUri: null,
      progress: null,
      manualRequired: false,
      startDownload,
      cancelDownload,
      retryDownload,
    };
  }

  return {
    accessPhase: 'ready' as const,
    displayUri: signedUrl.data,
    openUri: signedUrl.data,
    progress: null,
    manualRequired: false,
    startDownload,
    cancelDownload,
    retryDownload,
  };
}

/** Batch download for multi-image stacks when manual download is required. */
export function useConversationAttachmentsBatchAccess(attachments: RequestMessageAttachment[]) {
  const [autoDownload] = useChatAttachmentAutoDownloadPreference();
  const pending = useMemo(
    () => attachments.filter((row) => attachmentNeedsManualDownload(row, autoDownload)),
    [attachments, autoDownload],
  );
  const manualRequired = pending.length > 0;

  const [urisById, setUrisById] = useState<Record<string, string>>({});
  const [cacheReady, setCacheReady] = useState(!manualRequired);
  const [phase, setPhase] = useState<'idle' | 'downloading' | 'ready' | 'failed'>('idle');
  const [progress, setProgress] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!manualRequired || pending.length === 0) {
      setCacheReady(true);
      return;
    }

    let cancelled = false;
    setCacheReady(false);
    setUrisById((current) => {
      for (const uri of Object.values(current)) revokeBlobUrl(uri);
      return {};
    });
    setPhase('idle');

    void (async () => {
      const next: Record<string, string> = {};
      try {
        for (const row of pending) {
          const url = await readConversationAttachmentCacheBlobUrl(row.storagePath);
          if (cancelled) {
            revokeBlobUrl(url);
            return;
          }
          if (url) next[row.id] = url;
        }
      } catch {
        if (!cancelled) setCacheReady(true);
        return;
      }

      if (cancelled) {
        for (const uri of Object.values(next)) revokeBlobUrl(uri);
        return;
      }

      setUrisById(next);
      if (Object.keys(next).length === pending.length) setPhase('ready');
      setCacheReady(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [manualRequired, pending]);

  const urisByIdRef = useRef(urisById);
  urisByIdRef.current = urisById;

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      for (const uri of Object.values(urisByIdRef.current)) revokeBlobUrl(uri);
    };
  }, []);

  useEffect(() => {
    if (!manualRequired) {
      abortRef.current?.abort();
      setPhase('idle');
      setProgress(null);
      setUrisById((current) => {
        for (const uri of Object.values(current)) revokeBlobUrl(uri);
        return {};
      });
    }
  }, [manualRequired]);

  const startDownload = useCallback(() => {
    const missing = pending.filter((row) => !urisById[row.id]);
    if (missing.length === 0) {
      setPhase('ready');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase('downloading');
    setProgress(0);

    const progressById: Record<string, number | null> = {};
    for (const row of missing) progressById[row.id] = 0;

    const reportCombined = () => {
      const values = Object.values(progressById);
      const known = values.filter((value): value is number => value != null);
      if (known.length === 0) {
        setProgress(null);
        return;
      }
      setProgress(known.reduce((sum, value) => sum + value, 0) / known.length);
    };

    void Promise.all(
      missing.map(async (row) => {
        const blobUrl = await downloadConversationAttachmentToBlobUrl(
          row.storagePath,
          (fraction) => {
            progressById[row.id] = fraction;
            reportCombined();
          },
          controller.signal,
          attachmentCacheMeta(row),
          { skipCache: true },
        );
        return { id: row.id, blobUrl };
      }),
    )
      .then((rows) => {
        if (controller.signal.aborted) {
          for (const row of rows) revokeBlobUrl(row.blobUrl);
          return;
        }
        setUrisById((previous) => {
          const next = { ...previous };
          for (const row of rows) next[row.id] = row.blobUrl;
          return next;
        });
        setProgress(null);
        setPhase('ready');
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          setPhase('idle');
          setProgress(null);
          return;
        }
        setProgress(null);
        setPhase('failed');
      });
  }, [pending, urisById]);

  const cancelDownload = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase('idle');
    setProgress(null);
  }, []);

  const retryDownload = useCallback(() => {
    startDownload();
  }, [startDownload]);

  const lead = attachments[0];
  const allReady = pending.every((row) => Boolean(urisById[row.id]));
  const leadUri =
    (lead ? resolveAttachmentLocalPreviewUri(lead) : null) ??
    (lead ? urisById[lead.id] : null) ??
    null;

  const accessPhase: ConversationAttachmentAccessPhase = !manualRequired
    ? 'auto_loading'
    : !cacheReady
      ? 'auto_loading'
      : phase === 'downloading'
        ? 'downloading'
        : phase === 'failed'
          ? 'failed'
          : allReady && pending.length > 0
            ? 'ready'
            : 'prompt';

  return {
    manualRequired,
    accessPhase,
    leadUri,
    urisById,
    progress: phase === 'downloading' ? progress : null,
    startDownload,
    cancelDownload,
    retryDownload,
  };
}