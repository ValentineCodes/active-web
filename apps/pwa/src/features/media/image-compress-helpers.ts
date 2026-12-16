/** Fit inside max long edge while preserving aspect ratio (even dimensions for video codecs). */
export function outputSizeForMaxLongEdge(
  width: number,
  height: number,
  maxLongEdgePx: number,
): { width: number; height: number } {
  if (width < 1 || height < 1) {
    return { width: maxLongEdgePx, height: maxLongEdgePx };
  }
  const longEdge = Math.max(width, height);
  if (longEdge <= maxLongEdgePx) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const ratio = maxLongEdgePx / longEdge;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

export function shouldPreferOriginalBytes(
  originalBytes: number,
  outputBytes: number,
  targetBytes: number,
): boolean {
  return outputBytes >= originalBytes && originalBytes <= targetBytes;
}

/** Clip length for browser re-encode when duration hint may be missing (chat picks). */
export function resolveVideoClipMs(input: {
  durationMs: number;
  measuredMs: number;
  fullLength: boolean;
  maxDurationMs: number;
}): number {
  const measured = input.measuredMs > 0 ? Math.round(input.measuredMs) : 0;
  const hint = input.durationMs > 0 ? Math.round(input.durationMs) : measured;
  if (hint <= 0) {
    throw new Error('Could not read video duration.');
  }
  if (input.fullLength) {
    return measured > 0 ? Math.min(hint, measured) : hint;
  }
  const ceiling = measured > 0 ? Math.min(hint, measured) : hint;
  return Math.min(ceiling, input.maxDurationMs);
}