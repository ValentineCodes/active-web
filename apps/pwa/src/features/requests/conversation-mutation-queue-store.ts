const DB_NAME = 'active-conversation-mutations';
const DB_VERSION = 1;
const STORE_NAME = 'items';

export type ConversationMutationQueueStatus = 'pending' | 'processing' | 'failed';

export type ConversationMutationQueueRecord =
  | {
      id: string;
      kind: 'send_text';
      userId: string;
      conversationId: string;
      pendingId: string;
      body: string;
      replyToMessageId: string | null;
      createdAtMs: number;
      status: ConversationMutationQueueStatus;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      kind: 'emoji_reaction';
      userId: string;
      conversationId: string;
      messageId: string;
      emoji: string;
      targetViewerEmoji: string | null;
      createdAtMs: number;
      status: ConversationMutationQueueStatus;
      attempts: number;
      lastError?: string;
    };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error ?? new Error('Could not open mutation queue.'));
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('userId_createdAtMs', ['userId', 'createdAtMs']);
        store.createIndex('conversationId', 'conversationId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
  });
}

function transaction<T>(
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
        tx.onerror = () => reject(tx.error ?? new Error('Mutation queue transaction failed.'));
      }),
  );
}

export async function putConversationMutationRecord(
  record: ConversationMutationQueueRecord,
): Promise<void> {
  await transaction('readwrite', (store) => store.put(record));
}

export async function deleteConversationMutationRecord(id: string): Promise<void> {
  await transaction('readwrite', (store) => store.delete(id));
}

export async function listConversationMutationRecordsForUser(
  userId: string,
): Promise<ConversationMutationQueueRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('userId_createdAtMs');
    const range = IDBKeyRange.bound([userId, 0], [userId, Number.MAX_SAFE_INTEGER]);
    const request = index.getAll(range);
    request.onsuccess = () => {
      const rows = (request.result ?? []) as ConversationMutationQueueRecord[];
      resolve(rows.sort((a, b) => a.createdAtMs - b.createdAtMs));
    };
    request.onerror = () => reject(request.error ?? new Error('Could not read mutation queue.'));
  });
}

export async function listConversationMutationRecordsForConversation(
  conversationId: string,
): Promise<ConversationMutationQueueRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('conversationId');
    const request = index.getAll(conversationId);
    request.onsuccess = () => {
      const rows = (request.result ?? []) as ConversationMutationQueueRecord[];
      resolve(rows.sort((a, b) => a.createdAtMs - b.createdAtMs));
    };
    request.onerror = () => reject(request.error ?? new Error('Could not read mutation queue.'));
  });
}