/** iOS Safari often stores IndexedDB blobs without a usable `type` for `<img src=blob:…>`. */
export function attachmentCacheBlobMimeType(blob: Blob, mimeType: string): string {
  const declared = mimeType.split(';')[0]?.trim().toLowerCase();
  if (blob.type && blob.type !== 'application/octet-stream') return blob.type;
  return declared || 'application/octet-stream';
}

/** Set declared MIME without copying whole video bytes (Safari `<video>` + IndexedDB blobs). */
export function blobWithAttachmentMime(blob: Blob, mimeType: string): Blob {
  const type = attachmentCacheBlobMimeType(blob, mimeType);
  if (blob.type === type) return blob;
  const declared = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (declared.startsWith('video/')) {
    return blob.slice(0, blob.size, type);
  }
  return new Blob([blob], { type });
}

export function attachmentVideoCacheBlobIsComplete(blobSize: number, declaredFileSize: number | null): boolean {
  if (declaredFileSize == null || declaredFileSize <= 0) return true;
  return blobSize >= declaredFileSize;
}

export async function displayableBlobFromCacheBytes(
  blob: Blob,
  mimeType: string,
): Promise<Blob | null> {
  if (blob.size === 0) return null;
  const declared = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (declared.startsWith('video/')) {
    return blobWithAttachmentMime(blob, mimeType);
  }
  const type = attachmentCacheBlobMimeType(blob, mimeType);
  const buffer = await blob.arrayBuffer();
  if (buffer.byteLength === 0) return null;
  return new Blob([buffer], { type });
}

export function attachmentCacheBlobMeetsDeclaredSize(
  blobSize: number,
  declaredFileSize: number | null,
): boolean {
  if (blobSize === 0) return false;
  if (declaredFileSize == null || declaredFileSize <= 0) return true;
  if (blobSize < Math.min(128, Math.floor(declaredFileSize * 0.02))) return false;
  return true;
}

export async function prepareAttachmentBlobForCache(
  blob: Blob,
  mimeType: string,
): Promise<Blob> {
  const type = attachmentCacheBlobMimeType(blob, mimeType);
  if (blob.type && blob.type !== 'application/octet-stream' && blob.type === type) {
    return blob;
  }
  const declared = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (declared.startsWith('video/')) {
    return blobWithAttachmentMime(blob, mimeType);
  }
  const buffer = await blob.arrayBuffer();
  return new Blob([buffer], { type });
}