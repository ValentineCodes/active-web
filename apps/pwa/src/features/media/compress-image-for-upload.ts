import {
  type ImageCompressProfileId,
  PWA_IMAGE_COMPRESS,
} from '@/config/media-compress';
import {
  outputSizeForMaxLongEdge,
  shouldPreferOriginalBytes,
} from '@/features/media/image-compress-helpers';

export type ImageCompressResult = {
  file: File;
  mimeType: string;
  compressed: boolean;
  originalBytes: number;
  outputBytes: number;
};

function resolveOutputMime(declared: string | null | undefined, extension: string | undefined): string {
  const normalized = declared?.split(';')[0]?.trim().toLowerCase();
  if (normalized === 'image/png' || extension === 'png') return 'image/png';
  if (normalized === 'image/webp' || extension === 'webp') return 'image/webp';
  return 'image/jpeg';
}

async function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not read the image.'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  jpegQuality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not process the image.'))),
      mime,
      mime === 'image/jpeg' ? jpegQuality : undefined,
    );
  });
}

function fileNameForMime(baseName: string | null | undefined, mimeType: string): string {
  const stamp = Date.now();
  const fallback =
    mimeType === 'image/png'
      ? `photo-${stamp}.png`
      : mimeType === 'image/webp'
        ? `photo-${stamp}.webp`
        : `photo-${stamp}.jpg`;
  if (!baseName?.trim()) return fallback;

  let name = baseName.trim();
  if (mimeType === 'image/jpeg') {
    name = name.replace(/\.(heic|heif|png|webp)$/i, '.jpg');
  }
  return name;
}

export async function compressImageBlobForUpload(
  source: Blob,
  options: {
    profile: ImageCompressProfileId;
    fileName?: string | null;
    declaredMime?: string | null;
    uriForExtension?: string;
  },
): Promise<ImageCompressResult> {
  const profile = PWA_IMAGE_COMPRESS[options.profile];
  const originalBytes = source.size;
  const extension =
    options.fileName?.split('.').pop()?.toLowerCase() ??
    options.uriForExtension?.split('?')[0]?.split('.').pop()?.toLowerCase();
  const mimeType = resolveOutputMime(options.declaredMime, extension);

  const img = await loadImageFromBlob(source);
  const { width, height } = outputSizeForMaxLongEdge(
    img.naturalWidth,
    img.naturalHeight,
    profile.maxLongEdgePx,
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not process the image.');
  ctx.drawImage(img, 0, 0, width, height);

  const blob = await canvasToBlob(canvas, mimeType, profile.jpegQuality);
  if (shouldPreferOriginalBytes(originalBytes, blob.size, profile.targetBytes)) {
    const keptMime =
      options.declaredMime?.split(';')[0]?.trim().toLowerCase() || mimeType;
    const kept =
      source instanceof File
        ? source
        : new File([source], options.fileName ?? fileNameForMime(null, keptMime), {
            type: keptMime,
          });
    return {
      file: kept,
      mimeType: keptMime,
      compressed: false,
      originalBytes,
      outputBytes: originalBytes,
    };
  }

  const file = new File([blob], fileNameForMime(options.fileName, mimeType), { type: mimeType });
  return {
    file,
    mimeType,
    compressed: true,
    originalBytes,
    outputBytes: file.size,
  };
}

export async function compressImageForUploadFromUri(
  uri: string,
  options: {
    profile: ImageCompressProfileId;
    fileName?: string | null;
    declaredMime?: string | null;
    existingFile?: File;
  },
): Promise<ImageCompressResult> {
  const blob =
    options.existingFile ??
    new Blob([new Uint8Array(await (await fetch(uri)).arrayBuffer())], {
      type: options.declaredMime ?? 'image/jpeg',
    });
  return compressImageBlobForUpload(blob, {
    profile: options.profile,
    fileName: options.fileName,
    declaredMime: options.declaredMime,
    uriForExtension: uri,
  });
}