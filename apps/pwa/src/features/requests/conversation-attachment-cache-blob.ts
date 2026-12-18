/** iOS Safari often stores IndexedDB blobs without a usable `type` for `<img src=blob:…>`. */
export function attachmentCacheBlobMimeType(blob: Blob, mimeType: string): string {
  const declared = mimeType.split(';')[0]?.trim().toLowerCase();
  if (blob.type && blob.type !== 'application/octet-stream') return blob.type;
  return declared || 'application/octet-stream';
}

export async function displayableBlobFromCacheBytes(
  blob: Blob,
  mimeType: string,
): Promise<Blob | null> {
  const buffer = await blob.arrayBuffer();
  if (buffer.byteLength === 0) return null;
  return new Blob([buffer], { type: attachmentCacheBlobMimeType(blob, mimeType) });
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
  const buffer = await blob.arrayBuffer();
  return new Blob([buffer], { type });
}