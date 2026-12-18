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

/** Stay conservative for low-memory devices (e.g. Raspberry Pi-class browsers). */
export const CONVERSATION_ATTACHMENT_CACHE_MAX_BYTES = 96 * 1024 * 1024;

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
        tx.onerror = () => reject(tx.error ?? new Error('Attachment cache transaction failed.'));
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

async function sumCacheBytes(): Promise<number> {
  const rows = await listRecordsByLastAccessedAsc();
  return rows.reduce((total, row) => total + row.byteSize, 0);
}

async function evictOldestUntilUnderLimit(keepStoragePath: string, incomingByteSize: number) {
  let total = await sumCacheBytes();
  const existing = await readRecord(keepStoragePath);
  if (existing) total -= existing.byteSize;
  total += incomingByteSize;

  if (total <= CONVERSATION_ATTACHMENT_CACHE_MAX_BYTES) return;

  const rows = await listRecordsByLastAccessedAsc();
  for (const row of rows) {
    if (total <= CONVERSATION_ATTACHMENT_CACHE_MAX_BYTES) break;
    if (row.storagePath === keepStoragePath) continue;
    await deleteRecord(row.storagePath);
    total -= row.byteSize;
  }
}

export async function readConversationAttachmentCacheBlob(
  storagePath: string,
): Promise<Blob | null> {
  const record = await readRecord(storagePath);
  if (!record) return null;

  const blob = await displayableBlobFromCacheBytes(record.blob, record.mimeType);
  const declaredMime = record.mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (
    !blob ||
    !attachmentCacheBlobMeetsDeclaredSize(blob.size, record.fileSize) ||
    (declaredMime.startsWith('video/') &&
      !attachmentVideoCacheBlobIsComplete(blob.size, record.fileSize))
  ) {
    await deleteRecord(storagePath);
    return null;
  }

  return blob;
}

export async function writeConversationAttachmentCache(
  storagePath: string,
  blob: Blob,
  meta: ConversationAttachmentCacheMeta,
): Promise<void> {
  const key = normalizeConversationAttachmentStoragePath(storagePath);
  const cachedBlob = await prepareAttachmentBlobForCache(blob, meta.mimeType);
  if (!attachmentCacheBlobMeetsDeclaredSize(cachedBlob.size, meta.fileSize)) {
    return;
  }
  const byteSize = cachedBlob.size;
  await evictOldestUntilUnderLimit(key, byteSize);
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
  await runTransaction('readwrite', (store) => store.put(record));
}