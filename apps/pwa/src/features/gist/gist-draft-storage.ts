import type { JSONContent } from '@tiptap/core';

import { type GistDraft, emptyGistDraft, parseGistDraft } from '@/features/gist/document-schema';

const STORAGE_VERSION = 'v1';

function draftStorageKey(userId: string) {
  return `active:gist-draft:${STORAGE_VERSION}:${userId}`;
}

export function readGistDraft(userId: string): GistDraft | null {
  try {
    const raw = localStorage.getItem(draftStorageKey(userId));
    if (!raw) return null;
    return parseGistDraft(JSON.parse(raw) as unknown);
  } catch {
    localStorage.removeItem(draftStorageKey(userId));
    return null;
  }
}

export function writeGistDraft(userId: string, draft: GistDraft): void {
  localStorage.setItem(draftStorageKey(userId), JSON.stringify(draft));
}

export function clearGistDraft(userId: string): void {
  localStorage.removeItem(draftStorageKey(userId));
}

export function buildGistDraftSnapshot(title: string, body: JSONContent): GistDraft {
  return { title, body };
}

export function readGistDraftOrEmpty(userId: string): GistDraft {
  return readGistDraft(userId) ?? emptyGistDraft();
}