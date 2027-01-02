import { CONVERSATION_ATTACHMENTS } from '@/config/index';
import { compressImageForUploadFromUri } from '@/features/media/compress-image-for-upload';
import {
  compressVideoForUpload,
  PostVideoCompressionUnsupportedError,
} from '@/features/media/compress-video-for-upload';
import { contentTypeForAsset, readUriBytes } from '@/features/profile/storage';
import { mimeKindFromWhitelist } from '@/features/requests/conversation-attachment-policy';
import { REQUEST_POST_VIDEO_ERRORS } from '@/features/requests/request-post-video-policy';
import { toast } from 'sonner';

export const CONVERSATION_MEDIA_BUCKET = 'conversation-media';

export type ConversationPickedAttachment = {
  uri: string;
  mimeType: string | null;
  name: string | null;
  durationMs?: number | null;
  fileSize?: number | null;
  file?: File;
};

export type ConversationAttachmentKind = 'image' | 'video' | 'file';

function assetFromFile(file: File): ConversationPickedAttachment {
  return {
    uri: URL.createObjectURL(file),
    mimeType: file.type || null,
    name: file.name,
    fileSize: file.size,
    file,
  };
}

function mimeTypeFromFileExtension(extension: string | null): string | null {
  if (!extension) return null;
  switch (extension) {
    case 'mp4':
    case 'm4v':
      return 'video/mp4';
    case 'mov':
      return 'video/quicktime';
    case '3gp':
      return 'video/3gpp';
    case '3g2':
      return 'video/3gpp2';
    case 'webm':
      return 'video/webm';
    case 'pdf':
      return 'application/pdf';
    case 'txt':
      return 'text/plain';
    case 'csv':
      return 'text/csv';
    case 'doc':
      return 'application/msword';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'xls':
      return 'application/vnd.ms-excel';
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'rtf':
      return 'application/rtf';
    case 'odt':
      return 'application/vnd.oasis.opendocument.text';
    case 'ods':
      return 'application/vnd.oasis.opendocument.spreadsheet';
    default:
      return null;
  }
}

export function inferConversationAttachmentKind(contentType: string): ConversationAttachmentKind {
  if (contentType.startsWith('image/')) return 'image';
  if (contentType.startsWith('video/')) return 'video';
  return 'file';
}

/** Re-encode images so location/device EXIF is not stored in conversation-media. */
export async function sanitizeConversationImageForUpload(
  attachment: ConversationPickedAttachment,
): Promise<ConversationPickedAttachment> {
  const declared = attachment.mimeType?.split(';')[0]?.trim().toLowerCase();
  const extension =
    attachment.name?.split('.').pop()?.toLowerCase() ??
    attachment.uri.split('?')[0]?.split('.').pop()?.toLowerCase();
  const isImage =
    declared?.startsWith('image/') ||
    extension === 'jpg' ||
    extension === 'jpeg' ||
    extension === 'png' ||
    extension === 'webp' ||
    extension === 'heic' ||
    extension === 'heif';

  if (!isImage) {
    return attachment;
  }

  const { file, mimeType } = await compressImageForUploadFromUri(attachment.uri, {
    profile: 'chat',
    fileName: attachment.name,
    declaredMime: attachment.mimeType,
    existingFile: attachment.file,
  });

  if (attachment.uri.startsWith('blob:')) {
    URL.revokeObjectURL(attachment.uri);
  }

  return {
    uri: URL.createObjectURL(file),
    mimeType,
    name: file.name,
    durationMs: attachment.durationMs,
    fileSize: file.size,
    file,
  };
}

export async function compressConversationVideoForUpload(
  attachment: ConversationPickedAttachment,
): Promise<ConversationPickedAttachment> {
  const sourceMime = contentTypeForAsset(
    { uri: attachment.uri, mimeType: attachment.mimeType },
    'video',
  );
  const sourceBlob =
    attachment.file ??
    new Blob([new Uint8Array(await readUriBytes(attachment.uri))], {
      type: sourceMime,
    });
  const durationMs = attachment.durationMs ?? 0;

  let uploadFile: File;
  let mimeType: string;
  try {
    const compressed = await compressVideoForUpload(sourceBlob, durationMs, 'videoChat');
    uploadFile = compressed.file;
    mimeType = compressed.mimeType;
  } catch (error) {
    if (error instanceof PostVideoCompressionUnsupportedError) {
      throw new Error(REQUEST_POST_VIDEO_ERRORS.compressionUnsupported);
    }
    throw new Error(
      error instanceof Error ? error.message : REQUEST_POST_VIDEO_ERRORS.compressionFailed,
    );
  }

  if (attachment.uri.startsWith('blob:')) {
    URL.revokeObjectURL(attachment.uri);
  }

  let name = attachment.name;
  if (name) {
    if (mimeType === 'video/mp4') name = name.replace(/\.(mov|webm|3gp|3g2)$/i, '.mp4');
    else if (mimeType === 'video/webm') name = name.replace(/\.(mov|mp4|3gp|3g2)$/i, '.webm');
  }

  return {
    uri: URL.createObjectURL(uploadFile),
    mimeType,
    name: name ?? uploadFile.name,
    durationMs: attachment.durationMs,
    fileSize: uploadFile.size,
    file: uploadFile,
  };
}

export function resolveConversationAttachmentKindFromPick(
  attachment: ConversationPickedAttachment,
  source: 'photo' | 'photos' | 'video' | 'file',
): ConversationAttachmentKind {
  if (source === 'photo' || source === 'photos') return 'image';
  if (source === 'video') return 'video';

  const mime = resolveConversationAttachmentContentType(attachment, 'file');
  return mimeKindFromWhitelist(mime) ?? inferConversationAttachmentKind(mime);
}

export function resolveConversationAttachmentContentType(
  attachment: ConversationPickedAttachment,
  kindHint: ConversationAttachmentKind,
): string {
  if (kindHint !== 'file') {
    return contentTypeForAsset(
      { uri: attachment.uri, mimeType: attachment.mimeType },
      kindHint === 'video' ? 'video' : 'photo',
    );
  }

  const declared = attachment.mimeType?.split(';')[0]?.trim().toLowerCase();
  if (declared && declared !== 'application/octet-stream') return declared;

  const extension =
    attachment.name?.split('.').pop()?.toLowerCase() ??
    attachment.uri.split('?')[0]?.split('.').pop()?.toLowerCase();
  return mimeTypeFromFileExtension(extension ?? null) ?? declared ?? 'application/octet-stream';
}

function pickFiles(accept: string, multiple: boolean, capture?: string): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    if (capture) input.setAttribute('capture', capture);
    input.style.display = 'none';
    document.body.appendChild(input);

    const cleanup = () => {
      input.removeEventListener('change', onChange);
      input.remove();
    };

    const onChange = () => {
      const files = input.files ? [...input.files] : [];
      cleanup();
      resolve(files);
    };

    input.addEventListener('change', onChange, { once: true });
    input.click();
  });
}

export async function takeConversationPhoto(): Promise<ConversationPickedAttachment | null> {
  const files = await pickFiles('image/*', false, 'environment');
  const file = files[0];
  return file ? assetFromFile(file) : null;
}

export async function recordConversationVideo(): Promise<ConversationPickedAttachment | null> {
  const files = await pickFiles('video/*', false, 'environment');
  const file = files[0];
  return file ? assetFromFile(file) : null;
}

export async function pickConversationMediaFromLibrary(
  maxCount: number,
): Promise<ConversationPickedAttachment[]> {
  const limit = Math.max(1, Math.min(maxCount, CONVERSATION_ATTACHMENTS.maxPerMessage));
  const files = await pickFiles('image/*,video/*', limit > 1);
  // Some files arrive with no usable type, so fall back to the file name.
  return files.slice(0, limit).map((file) => {
    const type = resolveConversationAttachmentContentType(
      { uri: file.name, mimeType: file.type || null, name: file.name },
      'file',
    );
    return assetFromFile(type === file.type ? file : new File([file], file.name, { type }));
  });
}

export function conversationBrowseAccept(): string {
  return [
    ...CONVERSATION_ATTACHMENTS.mimeTypes.file,
    ...CONVERSATION_ATTACHMENTS.mimeTypes.image,
    ...CONVERSATION_ATTACHMENTS.mimeTypes.video,
  ].join(',');
}

/** System file picker for chat (images, video, documents) — same multi-select gesture as gist compose. */
export async function browseConversationAttachments(
  maxCount: number,
): Promise<ConversationPickedAttachment[]> {
  const limit = Math.max(0, Math.min(maxCount, CONVERSATION_ATTACHMENTS.maxPerMessage));
  if (limit < 1) return [];

  const files = await pickFiles(conversationBrowseAccept(), limit > 1);
  if (files.length === 0) return [];

  if (files.length > limit) {
    toast.message(`Only the first ${limit} files were added.`);
  }

  return files.slice(0, limit).map(assetFromFile);
}

export async function chooseConversationFile(): Promise<ConversationPickedAttachment | null> {
  const picks = await browseConversationAttachments(1);
  return picks[0] ?? null;
}
