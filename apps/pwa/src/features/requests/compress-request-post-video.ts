import { REQUEST_POST_VIDEO } from '@/config/index';
import { pickLivePostVideoRecorderMimeType } from '@/features/requests/capture-live-request-post-video';
import { normalizePostVideoMime } from '@/features/requests/request-post-video-policy';
import { isAbortError } from '@/lib/supabase/errors';

/** WhatsApp-style target — well under the 50 MB product cap. */
export const POST_VIDEO_COMPRESS_TARGET_BYTES = 10 * 1024 * 1024;

/**
 * Matches react-native-compressor `maxSize` default (640): portrait → max height,
 * landscape → max width. Native auto mode derives bitrate from this footprint.
 */
export const POST_VIDEO_COMPRESS_MAX_SIZE_PX = 640;

const COMPRESS_FPS = 24;
/** ~0.5–0.7 Mbps at 640p — similar ballpark to compressor auto + our byte cap ladder. */
const COMPRESS_VIDEO_BITRATES = [700_000, 520_000, 360_000] as const;
const GIST_COMPRESS_VIDEO_BITRATES = [1_800_000, 1_400_000, 1_000_000] as const;
const AUDIO_BITS_PER_SECOND = 40_000;
/** Gist body playback benefits from sharper re-encode; still well under the 50 MB bucket cap. */
export const GIST_POST_VIDEO_COMPRESS_MAX_SIZE_PX = 960;
export const GIST_POST_VIDEO_COMPRESS_TARGET_BYTES = 20 * 1024 * 1024;

export type PostVideoCompressQuality = 'standard' | 'high';

type PostVideoCompressProfile = {
  maxSizePx: number;
  videoBitrates: readonly number[];
  targetBytes: number;
};

const POST_VIDEO_COMPRESS_PROFILES: Record<PostVideoCompressQuality, PostVideoCompressProfile> = {
  standard: {
    maxSizePx: POST_VIDEO_COMPRESS_MAX_SIZE_PX,
    videoBitrates: COMPRESS_VIDEO_BITRATES,
    targetBytes: POST_VIDEO_COMPRESS_TARGET_BYTES,
  },
  high: {
    maxSizePx: GIST_POST_VIDEO_COMPRESS_MAX_SIZE_PX,
    videoBitrates: GIST_COMPRESS_VIDEO_BITRATES,
    targetBytes: GIST_POST_VIDEO_COMPRESS_TARGET_BYTES,
  },
};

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
  maxSize = POST_VIDEO_COMPRESS_MAX_SIZE_PX,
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

function throwCompressionAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Video compression aborted.', 'AbortError');
  }
}

async function reencodePostVideoBlob(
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
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    throwCompressionAborted(signal);
    await waitForVideoMetadata(video);
    throwCompressionAborted(signal);
    const measuredMs =
      Number.isFinite(video.duration) && video.duration > 0
        ? Math.round(video.duration * 1000)
        : Math.round(durationMs);
    const clipMs = fullLength
      ? Math.min(Math.round(durationMs), measuredMs)
      : Math.min(Math.round(durationMs), measuredMs, REQUEST_POST_VIDEO.maxDurationMs);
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

      /** Canvas path downscales like native transcode; raw captureStream skips resize. */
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
  return new File([blob], `post-video-compressed.${ext}`, { type: mimeType });
}

/**
 * Re-encodes post videos to a smaller MP4/WebM (MediaRecorder + canvas / captureStream).
 * Falls back to the original blob when re-encode is unavailable and the source is small enough.
 */
export type PostVideoCompressOptions = {
  quality?: PostVideoCompressQuality;
  /** Encode the full clip (gist). Default trims to request/project ≤10s cap. */
  fullLength?: boolean;
  signal?: AbortSignal;
};

export async function compressPostVideoForUpload(
  source: Blob,
  durationMs: number,
  options?: PostVideoCompressOptions,
): Promise<{ file: File; mimeType: string; compressed: boolean; originalBytes: number; outputBytes: number }> {
  const profile = POST_VIDEO_COMPRESS_PROFILES[options?.quality ?? 'standard'];
  const fullLength = options?.fullLength === true;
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
      const candidate = await reencodePostVideoBlob(
        source,
        durationMs,
        videoBps,
        profile.maxSizePx,
        fullLength,
        signal,
      );
      best = candidate;
      if (candidate.blob.size <= profile.targetBytes) break;
      if (fullLength && candidate.blob.size <= REQUEST_POST_VIDEO.maxBytes) break;
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) throw error;
      continue;
    }
  }

  if (!best) {
    if (originalBytes <= REQUEST_POST_VIDEO.maxBytes) {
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