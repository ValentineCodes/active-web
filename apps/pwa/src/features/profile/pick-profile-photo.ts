import { AVATAR_BUCKET, uploadPrivateObject } from '@/features/profile/storage';
import { supabase } from '@/lib/supabase/client';

function fileFromInput(input: HTMLInputElement): File | null {
  return input.files?.[0] ?? null;
}

export async function chooseProfilePhotoFromLibrary(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp,image/heic,image/heif';
    input.multiple = false;
    input.onchange = () => {
      resolve(fileFromInput(input));
    };
    input.click();
  });
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('The selected image could not be read.'));
    };
    image.src = url;
  });
}

function canvasToJpegBytes(canvas: HTMLCanvasElement, quality = 0.82): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('The photo could not be encoded.'));
          return;
        }
        void blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)));
      },
      'image/jpeg',
      quality,
    );
  });
}

/** Center-crop to square and encode as JPEG (library pick for edit profile). */
export async function squareCropFileToJpegBytes(file: File): Promise<Uint8Array> {
  const image = await loadImageFromFile(file);
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!width || !height) {
    throw new Error('The selected image is empty.');
  }

  const side = Math.min(width, height);
  const sx = Math.floor((width - side) / 2);
  const sy = Math.floor((height - side) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not process the photo.');
  ctx.drawImage(image, sx, sy, side, side, 0, 0, side, side);
  return canvasToJpegBytes(canvas);
}

export async function uploadProfilePhotoFromLibrary(
  userId: string,
  jpegBytes: Uint8Array,
): Promise<void> {
  const path = `${userId}/avatar.jpg`;
  await uploadPrivateObject(AVATAR_BUCKET, path, jpegBytes, 'image/jpeg', undefined, { upsert: true });

  const { error } = await supabase.rpc('confirm_avatar_library', { p_storage_path: path });
  if (error) throw error;
}