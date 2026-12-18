import type { RequestMessageAttachment } from '@/features/requests/conversation-message-model';

const previewsByAttachmentId = new Map<string, string>();
const previewsByStoragePath = new Map<string, string>();

/** Keeps composer blob URLs for the viewer's own sent attachments until the tab session ends. */
export function rememberOutgoingAttachmentLocalPreview(
  attachment: Pick<RequestMessageAttachment, 'id' | 'storagePath'>,
  localPreviewUri: string,
): void {
  if (!localPreviewUri) return;
  previewsByAttachmentId.set(attachment.id, localPreviewUri);
  if (attachment.storagePath) {
    previewsByStoragePath.set(attachment.storagePath, localPreviewUri);
  }
}

export function hasOutgoingAttachmentSessionPreview(
  attachment: Pick<RequestMessageAttachment, 'id' | 'storagePath'>,
): boolean {
  if (attachment.storagePath) {
    if (previewsByStoragePath.has(attachment.storagePath)) return true;
  }
  return previewsByAttachmentId.has(attachment.id);
}

export function resolveAttachmentLocalPreviewUri(
  attachment: Pick<RequestMessageAttachment, 'id' | 'storagePath' | 'localPreviewUri'>,
): string | undefined {
  if (attachment.storagePath.length === 0 && attachment.localPreviewUri) {
    return attachment.localPreviewUri;
  }
  if (attachment.storagePath) {
    const byPath = previewsByStoragePath.get(attachment.storagePath);
    if (byPath) return byPath;
    const byId = previewsByAttachmentId.get(attachment.id);
    if (byId) return byId;
    return undefined;
  }
  return attachment.localPreviewUri ?? previewsByAttachmentId.get(attachment.id);
}

export function enrichOutgoingAttachmentLocalPreview(
  attachment: RequestMessageAttachment,
): RequestMessageAttachment {
  const localPreviewUri = resolveAttachmentLocalPreviewUri(attachment);
  if (!localPreviewUri) {
    if (attachment.storagePath.length > 0 && attachment.localPreviewUri) {
      const { localPreviewUri: _removed, ...rest } = attachment;
      return rest;
    }
    return attachment;
  }
  if (localPreviewUri === attachment.localPreviewUri) {
    return attachment;
  }
  return { ...attachment, localPreviewUri };
}