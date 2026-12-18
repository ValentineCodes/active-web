'use client';

import { useCallback, useSyncExternalStore } from 'react';

const STORAGE_KEY = '@active/chat_attachment_auto_download';

function browserLocalStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    const storage = window.localStorage;
    if (storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function') {
      return storage;
    }
  } catch {
    // Blocked storage.
  }
  return null;
}

export function readChatAttachmentAutoDownload(): boolean {
  const storage = browserLocalStorage();
  if (!storage) return false;
  try {
    return storage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeChatAttachmentAutoDownload(enabled: boolean): void {
  const storage = browserLocalStorage();
  if (!storage) return;
  try {
    if (enabled) storage.setItem(STORAGE_KEY, '1');
    else storage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new Event('chat-attachment-auto-download'));
  } catch {
    // Ignore write failures.
  }
}

function subscribe(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) listener();
  };
  const onCustom = () => listener();
  window.addEventListener('storage', onStorage);
  window.addEventListener('chat-attachment-auto-download', onCustom);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('chat-attachment-auto-download', onCustom);
  };
}

export function useChatAttachmentAutoDownloadPreference(): [boolean, (next: boolean) => void] {
  const enabled = useSyncExternalStore(subscribe, readChatAttachmentAutoDownload, () => false);
  const setEnabled = useCallback((next: boolean) => writeChatAttachmentAutoDownload(next), []);
  return [enabled, setEnabled];
}