import { CONVERSATION_ATTACHMENTS, REQUEST_POST_VIDEO } from '@/config/index';

export const PWA_IMAGE_COMPRESS = {
  listing: {
    maxLongEdgePx: 1920,
    jpegQuality: 0.85,
    targetBytes: CONVERSATION_ATTACHMENTS.maxBytes.image,
  },
  chat: {
    maxLongEdgePx: 1280,
    jpegQuality: 0.85,
    targetBytes: CONVERSATION_ATTACHMENTS.maxBytes.image,
  },
} as const;

export type ImageCompressProfileId = keyof typeof PWA_IMAGE_COMPRESS;

/** WhatsApp-style target — well under the 50 MB product cap. */
export const VIDEO_COMPRESS_STANDARD_TARGET_BYTES = 10 * 1024 * 1024;
export const VIDEO_COMPRESS_GIST_TARGET_BYTES = 20 * 1024 * 1024;

export const VIDEO_COMPRESS_STANDARD_MAX_PX = 640;
export const VIDEO_COMPRESS_GIST_MAX_PX = 960;

const STANDARD_VIDEO_BITRATES = [700_000, 520_000, 360_000] as const;
const GIST_VIDEO_BITRATES = [1_800_000, 1_400_000, 1_000_000] as const;

export type VideoCompressProfileId = 'videoStandard' | 'videoChat' | 'videoGist';

export type VideoCompressProfile = {
  maxSizePx: number;
  videoBitrates: readonly number[];
  targetBytes: number;
  hardMaxBytes: number;
  fullLength: boolean;
};

export const PWA_VIDEO_COMPRESS: Record<VideoCompressProfileId, VideoCompressProfile> = {
  videoStandard: {
    maxSizePx: VIDEO_COMPRESS_STANDARD_MAX_PX,
    videoBitrates: STANDARD_VIDEO_BITRATES,
    targetBytes: VIDEO_COMPRESS_STANDARD_TARGET_BYTES,
    hardMaxBytes: REQUEST_POST_VIDEO.maxBytes,
    fullLength: false,
  },
  videoChat: {
    maxSizePx: VIDEO_COMPRESS_STANDARD_MAX_PX,
    videoBitrates: STANDARD_VIDEO_BITRATES,
    targetBytes: VIDEO_COMPRESS_STANDARD_TARGET_BYTES,
    hardMaxBytes: CONVERSATION_ATTACHMENTS.maxBytes.video,
    fullLength: true,
  },
  videoGist: {
    maxSizePx: VIDEO_COMPRESS_GIST_MAX_PX,
    videoBitrates: GIST_VIDEO_BITRATES,
    targetBytes: VIDEO_COMPRESS_GIST_TARGET_BYTES,
    hardMaxBytes: REQUEST_POST_VIDEO.maxBytes,
    fullLength: true,
  },
};