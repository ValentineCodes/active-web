import { REQUEST_POST_VIDEO } from '@/config/index';

export const REQUEST_POST_VIDEO_ERRORS = {
  unsupportedType: "This video type isn't supported.",
  tooLong: 'Video must be 10 seconds or less.',
  tooLarge: 'This video is too large.',
  unreadable: 'Could not read this video.',
  compressionUnsupported:
    'This video is too large to upload from this browser without compression. Try a shorter clip or a newer browser.',
  compressionFailed: 'Could not compress this video on your device. Try again or use a shorter clip.',
} as const;

const VIDEO_MIME = new Set<string>(REQUEST_POST_VIDEO.mimeTypes);

export function normalizePostVideoMime(mime: string | null | undefined): string {
  return mime?.split(';')[0]?.trim().toLowerCase() ?? '';
}

export function assertPostVideoMime(mime: string | null | undefined) {
  const normalized = normalizePostVideoMime(mime);
  if (!normalized || !VIDEO_MIME.has(normalized)) {
    throw new Error(REQUEST_POST_VIDEO_ERRORS.unsupportedType);
  }
  return normalized;
}

export function assertPostVideoDurationMs(durationMs: number | null | undefined) {
  if (durationMs == null || !Number.isFinite(durationMs) || durationMs <= 0) {
    throw new Error(REQUEST_POST_VIDEO_ERRORS.unreadable);
  }
  if (durationMs > REQUEST_POST_VIDEO.maxDurationMs) {
    throw new Error(REQUEST_POST_VIDEO_ERRORS.tooLong);
  }
}

export function assertPostVideoByteSize(byteLength: number) {
  if (byteLength > REQUEST_POST_VIDEO.maxBytes) {
    throw new Error(REQUEST_POST_VIDEO_ERRORS.tooLarge);
  }
}

export function mapPostVideoError(error: unknown): string {
  if (error instanceof Error) {
    const message = error.message.trim();
    if (Object.values(REQUEST_POST_VIDEO_ERRORS).includes(message as (typeof REQUEST_POST_VIDEO_ERRORS)[keyof typeof REQUEST_POST_VIDEO_ERRORS])) {
      return message;
    }
  }
  return REQUEST_POST_VIDEO_ERRORS.unreadable;
}