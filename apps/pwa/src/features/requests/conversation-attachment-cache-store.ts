import {
  attachmentCacheBlobMeetsDeclaredSize,
  attachmentVideoCacheBlobIsComplete,
  displayableBlobFromCacheBytes,
  prepareAttachmentBlobForCache,
} from '@/features/requests/conversation-attachment-cache-blob';
import { normalizeConversationAttachmentStoragePath } from '@/features/requests/conversation-attachment-storage-path';

const DB_NAME = 'active-conversation-attachment-cache';
const DB_VERSION = 1;
const STORE_NAME = 'blobs';

export type ConversationAttachmentCacheMeta = {
  fileName: string | null;
  mimeType: string;
  fileSize: number | null;
};

type ConversationAttachmentCacheRecord = ConversationAttachmentCacheMeta & {
  storagePath: string;
  blob: Blob;
  byteSize: number;
  cachedAtMs: number;
  lastAccessedMs: number;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error ?? new Error('Could not open attachment cache.'));
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'storagePath' });
        store.createIndex('lastAccessedMs', 'lastAccessedMs', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
  });
}

function runTransaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | void> {
  return openDb().then(
    (db) =>
      new Promise<T | void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode);
        const store = tx.objectStore(STORE_NAME);
        const result = run(store);
        tx.oncomplete = () => resolve(result instanceof IDBRequest ? result.result : undefined);
        tx.onabort = () => reject(tx.error ?? new Error('Attachment cache transaction aborted.'));
      }),
  );
}

async function readRecord(storagePath: string): Promise<ConversationAttachmentCacheRecord | null> {
  const key = normalizeConversationAttachmentStoragePath(storagePath);
  const row = await runTransaction<ConversationAttachmentCacheRecord | undefined>('readonly', (store) =>
    store.get(key),
  );
  return row ?? null;
}

async function listRecordsByLastAccessedAsc(): Promise<ConversationAttachmentCacheRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('lastAccessedMs');
    const request = index.getAll();
    request.onerror = () => reject(request.error ?? new Error('Could not read attachment cache.'));
    request.onsuccess = () => resolve((request.result ?? []) as ConversationAttachmentCacheRecord[]);
  });
}

async function deleteRecord(storagePath: string): Promise<void> {
  const key = normalizeConversationAttachmentStoragePath(storagePath);
  await runTransaction('readwrite', (store) => store.delete(key));
}

/** No size cap: old files are dropped only when the device refuses a write for lack of space. */
async function putEvictingWhenFull(record: ConversationAttachmentCacheRecord): Promise<void> {
  let oldest: ConversationAttachmentCacheRecord[] | null = null;
  for (;;) {
    try {
      await runTransaction('readwrite', (store) => store.put(record));
      return;
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'QuotaExceededError') throw error;
      oldest ??= (await listRecordsByLastAccessedAsc()).filter(
        (row) => row.storagePath !== record.storagePath,
      );
      const victim = oldest.shift();
      if (!victim) throw error;
      await deleteRecord(victim.storagePath);
    }
  }
}

/** Asks the browser not to clear the cache on its own; it may decline. */
function requestPersistentStorage() {
  if (typeof navigator === 'undefined') return;
  void navigator.storage?.persist?.().catch(() => undefined);
}

/** Buckets share one IndexedDB store; prefixing keeps a request-media path from ever
 * colliding with a conversation-media path of the same shape. */
function cacheKey(bucket: AttachmentCacheBucket, storagePath: string): string {
  return `${bucket}:${normalizeConversationAttachmentStoragePath(storagePath)}`;
}

export type AttachmentCacheBucket = 'conversation' | 'request';

export async function readConversationAttachmentCacheBlob(
  storagePath: string,
  bucket: AttachmentCacheBucket = 'conversation',
): Promise<Blob | null> {
  const key = cacheKey(bucket, storagePath);
  const record = await readRecord(key);
  if (!record) return null;

  const blob = await displayableBlobFromCacheBytes(record.blob, record.mimeType);
  const declaredMime = record.mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (
    !blob ||
    !attachmentCacheBlobMeetsDeclaredSize(blob.size, record.fileSize) ||
    (declaredMime.startsWith('video/') &&
      !attachmentVideoCacheBlobIsComplete(blob.size, record.fileSize))
  ) {
    await deleteRecord(key);
    return null;
  }

  return blob;
}

export async function writeConversationAttachmentCache(
  storagePath: string,
  blob: Blob,
  meta: ConversationAttachmentCacheMeta,
  bucket: AttachmentCacheBucket = 'conversation',
): Promise<void> {
  const key = cacheKey(bucket, storagePath);
  const cachedBlob = await prepareAttachmentBlobForCache(blob, meta.mimeType);
  if (!attachmentCacheBlobMeetsDeclaredSize(cachedBlob.size, meta.fileSize)) {
    return;
  }
  const byteSize = cachedBlob.size;
  requestPersistentStorage();
  const now = Date.now();
  const record: ConversationAttachmentCacheRecord = {
    storagePath: key,
    blob: cachedBlob,
    byteSize,
    fileName: meta.fileName,
    mimeType: meta.mimeType,
    fileSize: meta.fileSize,
    cachedAtMs: now,
    lastAccessedMs: now,
  };
  await putEvictingWhenFull(record);
}