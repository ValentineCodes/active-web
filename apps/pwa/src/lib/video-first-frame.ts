/**
 * iOS paints nothing for a paused video without a poster until it is asked to seek, so the
 * tile looks like it never loaded. A media fragment asks for the first frame.
 */
export function videoFirstFrameSrc(url: string, poster?: string | null): string {
  if (poster || url.includes('#')) return url;
  return `${url}#t=0.001`;
}
