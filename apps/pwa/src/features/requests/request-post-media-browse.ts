import { REQUEST_POST_VIDEO } from '@/config/index';
import { buildRequestPostVideoAssetFromFile, type RequestPostVideoAsset } from '@/features/requests/request-post-video';
import { mapPostVideoError } from '@/features/requests/request-post-video-policy';
import { type RequestPhotoAsset } from '@/features/requests/request-media';

const REQUEST_POST_IMAGE_ACCEPT =
  'image/jpeg,image/png,image/webp,image/heic,image/heif';

function requestPostBrowseAccept(): string {
  return `${REQUEST_POST_IMAGE_ACCEPT},${REQUEST_POST_VIDEO.mimeTypes.join(',')},video/*,image/*`;
}

function fileExtension(file: File): string | null {
  return file.name.split('.').pop()?.toLowerCase() ?? null;
}

function isRequestPostImageFile(file: File): boolean {
  const mime = file.type?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (mime.startsWith('video/')) return false;
  if (mime.startsWith('image/')) return true;
  const ext = fileExtension(file);
  return (
    ext === 'jpg' ||
    ext === 'jpeg' ||
    ext === 'png' ||
    ext === 'webp' ||
    ext === 'heic' ||
    ext === 'heif'
  );
}

function isRequestPostVideoFile(file: File): boolean {
  const mime = file.type?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (mime.startsWith('image/')) return false;
  if (mime.startsWith('video/')) return true;
  const ext = fileExtension(file);
  return (
    ext === 'mp4' ||
    ext === 'mov' ||
    ext === 'qt' ||
    ext === 'webm' ||
    ext === '3gp' ||
    ext === '3g2' ||
    ext === 'm4v'
  );
}

export function pickRequestPostMediaFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = requestPostBrowseAccept();
    input.multiple = false;
    input.style.display = 'none';
    document.body.appendChild(input);

    const cleanup = () => {
      input.removeEventListener('change', onChange);
      input.remove();
    };

    const onChange = () => {
      const file = input.files?.[0] ?? null;
      cleanup();
      resolve(file);
    };

    input.addEventListener('change', onChange, { once: true });
    input.click();
  });
}

function photoAssetFromFile(file: File): RequestPhotoAsset {
  return {
    uri: URL.createObjectURL(file),
    mimeType: file.type || null,
    file,
  };
}

export type RequestPostMediaBrowseResult =
  | { kind: 'photo'; asset: RequestPhotoAsset }
  | { kind: 'video'; asset: RequestPostVideoAsset };

export function requestPostMediaFileIsVideo(file: File): boolean {
  return isRequestPostVideoFile(file);
}

export async function requestPostMediaFromFile(file: File): Promise<RequestPostMediaBrowseResult> {
  if (isRequestPostImageFile(file)) {
    return { kind: 'photo', asset: photoAssetFromFile(file) };
  }
  if (isRequestPostVideoFile(file)) {
    try {
      const asset = await buildRequestPostVideoAssetFromFile(file);
      return { kind: 'video', asset };
    } catch (error) {
      throw new Error(mapPostVideoError(error));
    }
  }

  throw new Error('Choose a photo or video.');
}

/** System file picker for one request/project post photo or short video. */
export async function browseRequestPostMedia(): Promise<RequestPostMediaBrowseResult | null> {
  const file = await pickRequestPostMediaFile();
  if (!file) return null;
  return requestPostMediaFromFile(file);
}