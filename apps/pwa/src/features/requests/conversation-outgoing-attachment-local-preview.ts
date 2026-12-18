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

export function resolveAttachmentLocalPreviewUri(
  attachment: Pick<RequestMessageAttachment, 'id' | 'storagePath' | 'localPreviewUri'>,
): string | undefined {
  if (attachment.localPreviewUri) return attachment.localPreviewUri;
  if (attachment.storagePath) {
    const byPath = previewsByStoragePath.get(attachment.storagePath);
    if (byPath) return byPath;
  }
  return previewsByAttachmentId.get(attachment.id);
}

export function enrichOutgoingAttachmentLocalPreview(
  attachment: RequestMessageAttachment,
): RequestMessageAttachment {
  const localPreviewUri = resolveAttachmentLocalPreviewUri(attachment);
  if (!localPreviewUri || localPreviewUri === attachment.localPreviewUri) {
    return attachment;
  }
  return { ...attachment, localPreviewUri };
}