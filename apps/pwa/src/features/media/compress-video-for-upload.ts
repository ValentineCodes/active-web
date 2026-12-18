import { REQUEST_POST_VIDEO } from '@/config/index';
import {
  PWA_VIDEO_COMPRESS,
  type VideoCompressProfileId,
  VIDEO_COMPRESS_GIST_MAX_PX,
  VIDEO_COMPRESS_STANDARD_MAX_PX,
} from '@/config/media-compress';
import { pickLivePostVideoRecorderMimeType } from '@/features/requests/capture-live-request-post-video';
import { resolveVideoClipMs } from '@/features/media/image-compress-helpers';
import { normalizePostVideoMime } from '@/features/requests/request-post-video-policy';
import { isAbortError } from '@/lib/supabase/errors';

export {
  VIDEO_COMPRESS_GIST_MAX_PX as GIST_POST_VIDEO_COMPRESS_MAX_SIZE_PX,
  VIDEO_COMPRESS_STANDARD_MAX_PX as POST_VIDEO_COMPRESS_MAX_SIZE_PX,
} from '@/config/media-compress';
export {
  VIDEO_COMPRESS_GIST_TARGET_BYTES as GIST_POST_VIDEO_COMPRESS_TARGET_BYTES,
  VIDEO_COMPRESS_STANDARD_TARGET_BYTES as POST_VIDEO_COMPRESS_TARGET_BYTES,
} from '@/config/media-compress';

export type PostVideoCompressQuality = 'standard' | 'high';

export class PostVideoCompressionUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PostVideoCompressionUnsupportedError';
  }
}

export function canCompressPostVideoInBrowser(): boolean {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') return false;
  const probe = document.createElement('canvas');
  return typeof probe.captureStream === 'function';
}

function evenPx(n: number): number {
  const v = Math.max(2, Math.round(n));
  return v % 2 === 0 ? v : v - 1;
}

/** Same rule as react-native-compressor `maxSize` (portrait height / landscape width). */
export function outputSizeForCompressorMaxSize(
  width: number,
  height: number,
  maxSize = VIDEO_COMPRESS_STANDARD_MAX_PX,
): { width: number; height: number } {
  if (width < 1 || height < 1) {
    return { width: evenPx(maxSize), height: evenPx((maxSize * 16) / 9) };
  }
  const portrait = height >= width;
  if (portrait) {
    if (height <= maxSize) return { width: evenPx(width), height: evenPx(height) };
    const ratio = maxSize / height;
    return { width: evenPx(width * ratio), height: evenPx(maxSize) };
  }
  if (width <= maxSize) return { width: evenPx(width), height: evenPx(height) };
  const ratio = maxSize / width;
  return { width: evenPx(maxSize), height: evenPx(height * ratio) };
}

function needsDownscale(sourceW: number, sourceH: number, outW: number, outH: number): boolean {
  return outW < sourceW - 2 || outH < sourceH - 2;
}

function recorderMimeType(): string {
  return pickLivePostVideoRecorderMimeType();
}

function extensionForCompressedMime(mime: string): string {
  return mime === 'video/mp4' ? 'mp4' : 'webm';
}

async function waitForVideoMetadata(video: HTMLVideoElement): Promise<void> {
  if (video.readyState >= 1 && video.videoWidth > 0) return;
  await new Promise<void>((resolve, reject) => {
    const onMeta = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      cleanup();
      reject(new Error('Could not load this video for compression.'));
    };
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', onMeta);
      video.removeEventListener('error', onErr);
    };
    video.addEventListener('loadedmetadata', onMeta);
    video.addEventListener('error', onErr);
  });
}

type VideoElementWithCapture = HTMLVideoElement & {
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
};

function captureStreamFromVideo(video: HTMLVideoElement): MediaStream | null {
  const node = video as VideoElementWithCapture;
  if (typeof node.captureStream === 'function') return node.captureStream();
  if (typeof node.mozCaptureStream === 'function') return node.mozCaptureStream();
  return null;
}

/** Canvas captureStream is video-only; element captureStream can include audio when not muted. */
function configureVideoForCompressionCapture(video: HTMLVideoElement) {
  video.muted = false;
  video.volume = 0;
  video.playsInline = true;
}

function mergeAudioFromVideoElement(video: HTMLVideoElement, stream: MediaStream): MediaStream {
  if (stream.getAudioTracks().length > 0) return stream;
  const fromElement = captureStreamFromVideo(video);
  const audioTrack = fromElement?.getAudioTracks()[0];
  if (!audioTrack) return stream;

  const merged = new MediaStream();
  for (const track of stream.getVideoTracks()) merged.addTrack(track);
  merged.addTrack(audioTrack);
  return merged;
}

function throwCompressionAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Video compression aborted.', 'AbortError');
  }
}

const COMPRESS_FPS = 24;
const AUDIO_BITS_PER_SECOND = 40_000;

async function reencodeVideoBlob(
  source: Blob,
  durationMs: number,
  videoBitsPerSecond: number,
  maxSizePx: number,
  fullLength: boolean,
  signal?: AbortSignal,
): Promise<{ blob: Blob; mimeType: string }> {
  const url = URL.createObjectURL(source);
  const video = document.createElement('video');
  video.src = url;
  configureVideoForCompressionCapture(video);
  video.preload = 'auto';

  try {
    throwCompressionAborted(signal);
    await waitForVideoMetadata(video);
    throwCompressionAborted(signal);
    const measuredMs =
      Number.isFinite(video.duration) && video.duration > 0
        ? Math.round(video.duration * 1000)
        : 0;
    const clipMs = resolveVideoClipMs({
      durationMs,
      measuredMs,
      fullLength,
      maxDurationMs: REQUEST_POST_VIDEO.maxDurationMs,
    });
    const clipSec = clipMs / 1000;
    const sourceW = video.videoWidth;
    const sourceH = video.videoHeight;
    const { width, height } = outputSizeForCompressorMaxSize(sourceW, sourceH, maxSizePx);

    const mimeType = recorderMimeType();
    const recorderOptions: MediaRecorderOptions = {
      mimeType,
      videoBitsPerSecond,
      audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
    };

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not prepare video compression.');

    return await new Promise((resolve, reject) => {
      const chunks: BlobPart[] = [];
      let recorder: MediaRecorder | null = null;
      let rafId = 0;
      let stopTimer = 0;

      let onAbort: (() => void) | null = null;

      const cleanup = () => {
        window.clearTimeout(stopTimer);
        if (rafId) window.cancelAnimationFrame(rafId);
        if (onAbort && signal) signal.removeEventListener('abort', onAbort);
        onAbort = null;
        video.pause();
        video.removeAttribute('src');
        video.load();
        URL.revokeObjectURL(url);
      };

      if (signal) {
        onAbort = () => {
          cleanup();
          const reason = signal.reason;
          if (reason instanceof DOMException && reason.name === 'TimeoutError') {
            reject(reason);
            return;
          }
          reject(new DOMException('Video compression aborted.', 'AbortError'));
        };
        signal.addEventListener('abort', onAbort);
        if (signal.aborted) {
          onAbort();
          return;
        }
      }

      const finishStop = () => {
        if (!recorder || recorder.state === 'inactive') return;
        try {
          recorder.stop();
        } catch {
          cleanup();
          reject(new Error('Video compression failed.'));
        }
      };

      const useDirectCapture =
        !needsDownscale(sourceW, sourceH, width, height) &&
        captureStreamFromVideo(video) != null;

      const startPlayback = async () => {
        let stream: MediaStream;
        const paintFrame = () => {
          ctx.drawImage(video, 0, 0, width, height);
        };

        if (useDirectCapture) {
          try {
            await video.play();
          } catch {
            throw new Error('Could not play this video for compression.');
          }
          stream = captureStreamFromVideo(video)!;
        } else {
          stream = canvas.captureStream(COMPRESS_FPS);
          const draw = () => {
            if (signal?.aborted) {
              finishStop();
              return;
            }
            if (video.ended || video.currentTime >= clipSec - 0.05) {
              finishStop();
              return;
            }
            paintFrame();
            rafId = window.requestAnimationFrame(draw);
          };
          video.onended = () => finishStop();
          try {
            video.currentTime = 0;
            await video.play();
          } catch {
            throw new Error('Could not play this video for compression.');
          }
          paintFrame();
          draw();
        }

        stream = mergeAudioFromVideoElement(video, stream);

        try {
          recorder = new MediaRecorder(stream, recorderOptions);
        } catch {
          throw new Error('This browser cannot re-encode video. Try a shorter clip or another browser.');
        }

        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) chunks.push(event.data);
        };
        recorder.onerror = () => {
          cleanup();
          reject(new Error('Video compression failed.'));
        };
        recorder.onstop = () => {
          cleanup();
          const normalized = normalizePostVideoMime(mimeType);
          const blob = new Blob(chunks, { type: normalized });
          if (blob.size < 1) {
            reject(new Error('Video compression produced an empty file.'));
            return;
          }
          resolve({ blob, mimeType: normalized });
        };

        recorder.start(400);
        stopTimer = window.setTimeout(() => finishStop(), clipSec * 1000 + 350);

        if (useDirectCapture) {
          video.onended = () => finishStop();
        }
      };

      void startPlayback().catch((error) => {
        cleanup();
        reject(error instanceof Error ? error : new Error('Video compression failed.'));
      });
    });
  } catch (error) {
    URL.revokeObjectURL(url);
    video.removeAttribute('src');
    throw error;
  }
}

function blobToFile(blob: Blob, mimeType: string): File {
  const ext = extensionForCompressedMime(mimeType);
  return new File([blob], `video-compressed.${ext}`, { type: mimeType });
}

export type VideoCompressOptions = {
  signal?: AbortSignal;
};

export async function compressVideoForUpload(
  source: Blob,
  durationMs: number,
  profileId: VideoCompressProfileId,
  options?: VideoCompressOptions,
): Promise<{ file: File; mimeType: string; compressed: boolean; originalBytes: number; outputBytes: number }> {
  const profile = PWA_VIDEO_COMPRESS[profileId];
  const signal = options?.signal;
  const originalBytes = source.size;

  throwCompressionAborted(signal);

  if (!canCompressPostVideoInBrowser()) {
    if (originalBytes > profile.targetBytes) {
      throw new PostVideoCompressionUnsupportedError(
        'This video is too large to upload from this browser. Use a shorter clip, Wi‑Fi, or a device with a newer browser that can compress video before upload.',
      );
    }
    const mime = normalizePostVideoMime(source.type) || 'video/mp4';
    return {
      file: source instanceof File ? source : blobToFile(source, mime),
      mimeType: mime,
      compressed: false,
      originalBytes,
      outputBytes: originalBytes,
    };
  }

  let best: { blob: Blob; mimeType: string } | null = null;

  for (const videoBps of profile.videoBitrates) {
    throwCompressionAborted(signal);
    try {
      const candidate = await reencodeVideoBlob(
        source,
        durationMs,
        videoBps,
        profile.maxSizePx,
        profile.fullLength,
        signal,
      );
      best = candidate;
      if (candidate.blob.size <= profile.targetBytes) break;
      if (profile.fullLength && candidate.blob.size <= profile.hardMaxBytes) break;
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) throw error;
      continue;
    }
  }

  if (!best) {
    if (originalBytes <= profile.hardMaxBytes) {
      const mime = normalizePostVideoMime(source.type) || 'video/mp4';
      return {
        file: source instanceof File ? source : blobToFile(source, mime),
        mimeType: mime,
        compressed: false,
        originalBytes,
        outputBytes: originalBytes,
      };
    }
    throw new Error(
      'Could not compress this video on your device. Try a shorter clip or record again in the app.',
    );
  }

  if (best.blob.size >= originalBytes && originalBytes <= profile.targetBytes) {
    const mime = normalizePostVideoMime(source.type) || best.mimeType;
    return {
      file: source instanceof File ? source : blobToFile(source, mime),
      mimeType: mime,
      compressed: false,
      originalBytes,
      outputBytes: originalBytes,
    };
  }

  const file = blobToFile(best.blob, best.mimeType);
  return {
    file,
    mimeType: best.mimeType,
    compressed: true,
    originalBytes,
    outputBytes: file.size,
  };
}

/** @deprecated Prefer compressVideoForUpload with an explicit profile id. */
export type PostVideoCompressOptions = {
  quality?: PostVideoCompressQuality;
  fullLength?: boolean;
  signal?: AbortSignal;
};

function profileIdFromLegacyOptions(options?: PostVideoCompressOptions): VideoCompressProfileId {
  if (options?.quality === 'high') return 'videoGist';
  if (options?.fullLength === true) return 'videoChat';
  return 'videoStandard';
}

export async function compressPostVideoForUpload(
  source: Blob,
  durationMs: number,
  options?: PostVideoCompressOptions,
): Promise<{ file: File; mimeType: string; compressed: boolean; originalBytes: number; outputBytes: number }> {
  return compressVideoForUpload(source, durationMs, profileIdFromLegacyOptions(options), {
    signal: options?.signal,
  });
}