export {
  canCompressPostVideoInBrowser,
  compressPostVideoForUpload,
  compressVideoForUpload,
  GIST_POST_VIDEO_COMPRESS_MAX_SIZE_PX,
  GIST_POST_VIDEO_COMPRESS_TARGET_BYTES,
  outputSizeForCompressorMaxSize,
  POST_VIDEO_COMPRESS_MAX_SIZE_PX,
  POST_VIDEO_COMPRESS_TARGET_BYTES,
  PostVideoCompressionUnsupportedError,
  type PostVideoCompressOptions,
  type PostVideoCompressQuality,
  type VideoCompressOptions,
} from '@/features/media/compress-video-for-upload';
export type { VideoCompressProfileId } from '@/config/media-compress';