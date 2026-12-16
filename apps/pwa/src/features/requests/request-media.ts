import { compressImageForUploadFromUri } from '@/features/media/compress-image-for-upload';
import {
  contentTypeForAsset,
  extensionForMime,
  readUriBytes,
  uploadPrivateObject,
} from '@/features/profile/storage';

export const REQUEST_MEDIA_BUCKET = 'request-media';
const REQUEST_PHOTO_LIMIT = 4;

export type RequestPhotoAsset = {
  uri: string;
  mimeType?: string | null;
  file?: File;
};

function fileFromInput(input: HTMLInputElement): File | null {
  return input.files?.[0] ?? null;
}

function assetFromFile(file: File): RequestPhotoAsset {
  const uri = URL.createObjectURL(file);
  return { uri, mimeType: file.type || null, file };
}

export async function takeRequestPhoto(): Promise<RequestPhotoAsset | null> {
  return pickSingleImage({ capture: 'environment' });
}

export async function chooseRequestPhotoFromLibrary(): Promise<RequestPhotoAsset | null> {
  return pickSingleImage();
}

async function pickSingleImage(options?: { capture?: string }): Promise<RequestPhotoAsset | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp,image/heic,image/heif';
    input.multiple = false;
    if (options?.capture) input.capture = options.capture;
    input.onchange = () => {
      const file = fileFromInput(input);
      resolve(file ? assetFromFile(file) : null);
    };
    input.click();
  });
}

export type RequestPhotoUploadProgress = (percent: number | null) => void;

export async function uploadRequestPhoto(
  userId: string,
  asset: RequestPhotoAsset,
  onProgress?: RequestPhotoUploadProgress,
): Promise<string> {
  const paths = await uploadRequestPhotos(userId, [asset], onProgress);
  const path = paths[0];
  if (!path) throw new Error('Could not upload the photo.');
  return path;
}

export async function pickRequestPhotos(
  slotsLeft: number,
  options?: {
    maxPerPick?: number;
    /** When true, return no assets if the user selects more than the allowed count. */
    rejectOverSelection?: boolean;
    onSelectionOverCap?: (selectedCount: number, allowedCount: number) => void;
  },
): Promise<RequestPhotoAsset[]> {
  const perPickCap = options?.maxPerPick ?? REQUEST_PHOTO_LIMIT;
  const limit = Math.min(slotsLeft, perPickCap);
  if (limit <= 0) return [];

  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp,image/heic,image/heif';
    input.multiple = limit > 1;
    input.onchange = () => {
      const files = input.files ? [...input.files] : [];
      if (files.length === 0) {
        resolve([]);
        return;
      }
      if (files.length > limit) {
        options?.onSelectionOverCap?.(files.length, limit);
        if (options?.rejectOverSelection) {
          resolve([]);
          return;
        }
      }
      resolve(files.slice(0, limit).map(assetFromFile));
    };
    input.click();
  });
}

const REQUEST_PHOTO_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

function assertRequestPhotoAsset(asset: { mimeType?: string | null }) {
  const mime =
    (asset.mimeType ?? 'image/jpeg').split(';')[0]?.trim().toLowerCase() ?? 'image/jpeg';
  if (!REQUEST_PHOTO_MIME.has(mime)) {
    throw new Error('Use a JPEG, PNG, WebP, or HEIC photo.');
  }
}

export async function uploadRequestPhotos(
  userId: string,
  assets: RequestPhotoAsset[],
  onProgress?: RequestPhotoUploadProgress,
): Promise<string[]> {
  const draftKey = `${Date.now()}`;
  const paths: string[] = [];

  for (let index = 0; index < assets.length; index += 1) {
    const asset = assets[index];
    if (!asset) continue;
    assertRequestPhotoAsset(asset);
    const compressed = await compressImageForUploadFromUri(asset.uri, {
      profile: 'listing',
      declaredMime: asset.mimeType,
      existingFile: asset.file,
    });
    const contentType = contentTypeForAsset(
      { uri: asset.uri, mimeType: compressed.mimeType },
      'photo',
    );
    const extension = extensionForMime(contentType);
    const path = `${userId}/drafts/${draftKey}/${index}.${extension}`;
    const bytes = new Uint8Array(await compressed.file.arrayBuffer());
    onProgress?.(null);
    await uploadPrivateObject(REQUEST_MEDIA_BUCKET, path, bytes, contentType, (fraction, lengthComputable) => {
      if (!onProgress) return;
      onProgress(lengthComputable ? Math.round(fraction * 100) : null);
    });
    onProgress?.(100);
    paths.push(path);
    if (asset.uri.startsWith('blob:')) URL.revokeObjectURL(asset.uri);
  }

  return paths;
}

export const requestPhotoLimit = REQUEST_PHOTO_LIMIT;
