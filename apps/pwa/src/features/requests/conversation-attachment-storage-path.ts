/** Same key shape as private object paths in `conversation-media` (no leading slash). */
export function normalizeConversationAttachmentStoragePath(storagePath: string): string {
  return storagePath.trim().replace(/^\/+/, '');
}