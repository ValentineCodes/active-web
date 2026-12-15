/** Maps the current photo's upload percent into overall batch progress (1-based index). */
export function gistPhotoBatchProgressPercent(
  photoIndex: number,
  photoCount: number,
  currentPhotoPercent: number | null,
): number | null {
  if (photoCount <= 0 || photoIndex < 1 || photoIndex > photoCount) return null;
  if (currentPhotoPercent == null) {
    return Math.round(((photoIndex - 1) / photoCount) * 100);
  }
  const overall = ((photoIndex - 1 + currentPhotoPercent / 100) / photoCount) * 100;
  return Math.min(100, Math.max(0, Math.round(overall)));
}