import { GIST_DRAFT_LIMITS, GIST_VIDEO_ERRORS, REQUEST_POST_VIDEO } from '@/config/index';
import {
  contentTypeForAsset,
  extensionForMime,
  readUriBytes,
  uploadPrivateObject,
} from '@/features/profile/storage';
import {
  assertPostVideoByteSize,
  assertPostVideoDurationMs,
  assertPostVideoMime,
  mapPostVideoError,
  normalizePostVideoMime,
  REQUEST_POST_VIDEO_ERRORS,
} from '@/features/requests/request-post-video-policy';
import { REQUEST_MEDIA_BUCKET } from '@/features/requests/request-media';
import {
  compressPostVideoForUpload,
  PostVideoCompressionUnsupportedError,
} from '@/features/requests/compress-request-post-video';

export { canUseLivePostVideoRecorder } from '@/features/requests/capture-live-request-post-video';

export type RequestPostVideoAsset = {
  uri: string;
  mimeType?: string | null;
  file?: File;
  durationMs: number;
  posterUri?: string | null;
};

export type UploadedRequestPostVideo = {
  videoPath: string;
  posterPath: string | null;
  durationMs: number;
};

/** Allow time for iOS fMP4 blobs (especially ~10s clips) to expose duration metadata. */
const METADATA_TIMEOUT_MS = 20_000;
const POSTER_TIMEOUT_MS = 3_000;
/** Fragmented MP4 duration can overshoot wall-clock recording length slightly. */
const METADATA_DURATION_GRACE_MS = 1_000;
const FILE_PICKER_FOCUS_SETTLE_MS = 450;
const FILE_PICKER_MAX_OPEN_MS = 5 * 60 * 1000;

function fileFromInput(input: HTMLInputElement): File | null {
  return input.files?.[0] ?? null;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(label)), ms);
    promise
      .then((value) => {
        window.clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        window.clearTimeout(timer);
        reject(error);
      });
  });
}

export function readVideoDurationMsFromUri(uri: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    let settled = false;
    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
      video.onseeked = null;
      video.ondurationchange = null;
      video.removeAttribute('src');
      video.load();
    };
    const finish = (ms: number) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(ms);
    };
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message));
    };
    video.onloadedmetadata = () => {
      const raw = video.duration;
      if (Number.isFinite(raw) && raw > 0) {
        finish(Math.round(raw * 1000));
        return;
      }
      video.onseeked = () => {
        if (Number.isFinite(video.duration) && video.duration > 0) {
          finish(Math.round(video.duration * 1000));
        }
      };
      try {
        video.currentTime = Math.min(0.25, (video.seekable.end(0) || 0.25) - 0.001);
      } catch {
        fail('Could not read this video.');
      }
    };
    video.ondurationchange = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        finish(Math.round(video.duration * 1000));
      }
    };
    video.onerror = () => fail('Could not read this video.');
    video.src = uri;
  });
}

export async function captureVideoPosterUri(videoUri: string): Promise<string | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const timer = window.setTimeout(() => finish(null), POSTER_TIMEOUT_MS);
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onseeked = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      resolve(value);
    };

    const drawFrame = () => {
      try {
        const width = video.videoWidth;
        const height = video.videoHeight;
        if (width < 1 || height < 1) {
          finish(null);
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(video, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              finish(null);
              return;
            }
            finish(URL.createObjectURL(blob));
          },
          'image/jpeg',
          0.85,
        );
      } catch {
        finish(null);
      }
    };

    video.onloadedmetadata = () => {
      video.onseeked = drawFrame;
      const target = Number.isFinite(video.duration) && video.duration > 0 ? Math.min(0.1, video.duration / 2) : 0;
      try {
        video.currentTime = target;
      } catch {
        drawFrame();
      }
    };
    video.onerror = () => finish(null);
    video.src = videoUri;
  });
}

function resolvePostVideoDurationMs(
  measuredMs: number,
  durationMsFallback?: number,
): number {
  const max = REQUEST_POST_VIDEO.maxDurationMs;

  if (!Number.isFinite(measuredMs) || measuredMs <= 0) {
    if (durationMsFallback != null) return durationMsFallback;
    throw new Error(REQUEST_POST_VIDEO_ERRORS.unreadable);
  }

  if (durationMsFallback != null) {
    if (measuredMs > max) return durationMsFallback;
    return measuredMs;
  }

  if (measuredMs > max + METADATA_DURATION_GRACE_MS) {
    throw new Error(REQUEST_POST_VIDEO_ERRORS.tooLong);
  }
  return measuredMs > max ? max : measuredMs;
}

/** Gist composer v1 — local preview; enforces gist duration cap, not request 10s post limit. */
export async function buildGistComposerVideoAssetFromFile(file: File): Promise<RequestPostVideoAsset> {
  const uri = URL.createObjectURL(file);
  try {
    let mimeType = normalizePostVideoMime(
      file.type || contentTypeForAsset({ uri: file.name, mimeType: file.type }, 'video'),
    );
    if (!mimeType.startsWith('video/')) {
      throw new Error(REQUEST_POST_VIDEO_ERRORS.unsupportedType);
    }

    let measuredMs = Number.NaN;
    try {
      measuredMs = await withTimeout(
        readVideoDurationMsFromUri(uri),
        METADATA_TIMEOUT_MS,
        GIST_VIDEO_ERRORS.unreadable,
      );
    } catch {
      measuredMs = Number.NaN;
    }

    if (!Number.isFinite(measuredMs) || measuredMs <= 0) {
      throw new Error(GIST_VIDEO_ERRORS.unreadable);
    }
    if (measuredMs > GIST_DRAFT_LIMITS.maxVideoDurationMs) {
      throw new Error(GIST_VIDEO_ERRORS.tooLong);
    }

    const durationMs = Math.round(measuredMs);

    return {
      uri,
      mimeType,
      file,
      durationMs,
      posterUri: null,
    };
  } catch (error) {
    URL.revokeObjectURL(uri);
    throw error;
  }
}

export async function buildRequestPostVideoAssetFromFile(
  file: File,
  options?: { durationMsFallback?: number },
): Promise<RequestPostVideoAsset> {
  const uri = URL.createObjectURL(file);
  try {
    const mimeType = assertPostVideoMime(
      file.type || contentTypeForAsset({ uri: file.name, mimeType: file.type }, 'video'),
    );
    assertPostVideoByteSize(file.size);

    let measuredMs: number;
    try {
      measuredMs = await withTimeout(
        readVideoDurationMsFromUri(uri),
        METADATA_TIMEOUT_MS,
        'Could not read this video.',
      );
    } catch {
      measuredMs = Number.NaN;
    }

    const durationMs = resolvePostVideoDurationMs(measuredMs, options?.durationMsFallback);
    assertPostVideoDurationMs(durationMs);

    return {
      uri,
      mimeType,
      file,
      durationMs,
      posterUri: null,
    };
  } catch (error) {
    URL.revokeObjectURL(uri);
    throw error;
  }
}

type PostVideoAssetBuilder = (file: File) => Promise<RequestPostVideoAsset>;

async function pickRequestPostVideos(
  slotsLeft: number,
  options?: { capture?: string; buildAsset?: PostVideoAssetBuilder },
): Promise<RequestPostVideoAsset[]> {
  const buildAsset = options?.buildAsset ?? buildRequestPostVideoAssetFromFile;
  const limit = Math.max(0, slotsLeft);
  if (limit === 0) return [];

  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = `${REQUEST_POST_VIDEO.mimeTypes.join(',')},video/*`;
    input.multiple = limit > 1 && !options?.capture;
    if (options?.capture) input.capture = options.capture;

    let settled = false;
    let focusDelayId = 0;
    const maxOpenId = window.setTimeout(() => finish([]), FILE_PICKER_MAX_OPEN_MS);

    const cleanup = () => {
      window.removeEventListener('focus', onWindowFocus);
      window.clearTimeout(focusDelayId);
      window.clearTimeout(maxOpenId);
    };

    const finish = (result: RequestPostVideoAsset[], error?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve(result);
    };

    const onWindowFocus = () => {
      if (settled) return;
      window.clearTimeout(focusDelayId);
      focusDelayId = window.setTimeout(() => {
        if (settled || input.files?.length) return;
        finish([]);
      }, FILE_PICKER_FOCUS_SETTLE_MS);
    };

    input.oncancel = () => finish([]);

    input.onchange = () => {
      void (async () => {
        const files = input.files ? [...input.files].slice(0, limit) : [];
        if (files.length === 0) {
          finish([]);
          return;
        }
        if (limit === 1) {
          const file = files[0];
          if (!file) {
            finish([]);
            return;
          }
          try {
            finish([await buildAsset(file)]);
          } catch (error) {
            finish([], new Error(mapPostVideoError(error)));
          }
          return;
        }
        const assets: RequestPostVideoAsset[] = [];
        for (const file of files) {
          try {
            assets.push(await buildAsset(file));
          } catch {
            // Skip invalid clips; caller may toast if nothing was added.
          }
        }
        finish(assets);
      })();
    };

    window.addEventListener('focus', onWindowFocus);
    input.click();
  });
}

async function pickSingleVideo(options?: { capture?: string }): Promise<RequestPostVideoAsset | null> {
  try {
    const assets = await pickRequestPostVideos(1, options);
    return assets[0] ?? null;
  } catch (error) {
    throw error;
  }
}

export async function chooseRequestPostVideosFromLibrary(
  slotsLeft: number,
): Promise<RequestPostVideoAsset[]> {
  return pickRequestPostVideos(slotsLeft);
}

export function mapGistVideoPickerError(error: unknown): string {
  if (error instanceof Error) {
    const message = error.message.trim();
    if (
      message === GIST_VIDEO_ERRORS.tooLong ||
      message === GIST_VIDEO_ERRORS.unreadable ||
      message === REQUEST_POST_VIDEO_ERRORS.unsupportedType
    ) {
      return message;
    }
  }
  return GIST_VIDEO_ERRORS.unreadable;
}

export async function chooseGistVideosFromLibrary(
  slotsLeft: number,
): Promise<RequestPostVideoAsset[]> {
  try {
    return await pickRequestPostVideos(slotsLeft, { buildAsset: buildGistComposerVideoAssetFromFile });
  } catch (error) {
    throw new Error(mapGistVideoPickerError(error));
  }
}

export async function recordGistVideoFromCamera(): Promise<RequestPostVideoAsset | null> {
  try {
    const assets = await pickRequestPostVideos(1, {
      capture: 'environment',
      buildAsset: buildGistComposerVideoAssetFromFile,
    });
    return assets[0] ?? null;
  } catch (error) {
    throw new Error(mapGistVideoPickerError(error));
  }
}

export async function chooseGistVideoFromLibrary(): Promise<RequestPostVideoAsset | null> {
  try {
    const assets = await pickRequestPostVideos(1, { buildAsset: buildGistComposerVideoAssetFromFile });
    return assets[0] ?? null;
  } catch (error) {
    throw new Error(mapGistVideoPickerError(error));
  }
}

/** Camera capture via native file picker (fallback when live recorder is unavailable). */
export async function recordRequestPostVideo(): Promise<RequestPostVideoAsset | null> {
  return pickSingleVideo({ capture: 'environment' });
}

export async function chooseRequestPostVideoFromLibrary(): Promise<RequestPostVideoAsset | null> {
  return pickSingleVideo();
}

export type RequestPostVideoUploadProgress = (percent: number | null) => void;

export async function uploadRequestPostVideo(
  userId: string,
  asset: RequestPostVideoAsset,
  onProgress?: RequestPostVideoUploadProgress,
): Promise<UploadedRequestPostVideo> {
  assertPostVideoDurationMs(asset.durationMs);
  const sourceMime = assertPostVideoMime(
    contentTypeForAsset({ uri: asset.uri, mimeType: asset.mimeType }, 'video'),
  );

  onProgress?.(null);
  const sourceBlob =
    asset.file ??
    new Blob([new Uint8Array(await readUriBytes(asset.uri))], {
      type: sourceMime,
    });

  let uploadFile: File;
  let contentType: string;
  try {
    const compressed = await compressPostVideoForUpload(sourceBlob, asset.durationMs);
    uploadFile = compressed.file;
    contentType = assertPostVideoMime(compressed.mimeType);
    onProgress?.(2);
  } catch (error) {
    if (error instanceof PostVideoCompressionUnsupportedError) {
      throw new Error(REQUEST_POST_VIDEO_ERRORS.compressionUnsupported);
    }
    throw new Error(
      error instanceof Error ? error.message : REQUEST_POST_VIDEO_ERRORS.compressionFailed,
    );
  }

  const extension = extensionForMime(contentType);
  const draftKey = `${Date.now()}`;
  const videoPath = `${userId}/drafts/${draftKey}/video.${extension}`;

  const videoBytes = new Uint8Array(await uploadFile.arrayBuffer());
  assertPostVideoByteSize(videoBytes.byteLength);
  onProgress?.(5);

  const videoShare = 0.9;
  await uploadPrivateObject(
    REQUEST_MEDIA_BUCKET,
    videoPath,
    videoBytes,
    contentType,
    (fraction, lengthComputable) => {
      const blended = 0.05 + fraction * videoShare;
      onProgress?.(lengthComputable ? Math.round(blended * 100) : null);
    },
  );

  let posterPath: string | null = null;
  const compressedPreviewUri = URL.createObjectURL(uploadFile);
  let posterSource: string | null;
  try {
    posterSource = await captureVideoPosterUri(compressedPreviewUri);
  } finally {
    URL.revokeObjectURL(compressedPreviewUri);
  }
  if (posterSource) {
    try {
      const posterBytes = await readUriBytes(posterSource);
      posterPath = `${userId}/drafts/${draftKey}/video-poster.jpg`;
      await uploadPrivateObject(
        REQUEST_MEDIA_BUCKET,
        posterPath,
        posterBytes,
        'image/jpeg',
        (fraction, lengthComputable) => {
          const blended = 0.95 + fraction * 0.05;
          onProgress?.(lengthComputable ? Math.round(blended * 100) : null);
        },
      );
    } catch {
      posterPath = null;
    }
    if (!asset.posterUri && posterSource.startsWith('blob:')) {
      URL.revokeObjectURL(posterSource);
    }
  }

  onProgress?.(100);

  return {
    videoPath,
    posterPath,
    durationMs: Math.round(asset.durationMs),
  };
}