const offsets = new Map<string, number>();

export function readScrollOffset(key: string): number {
  return offsets.get(key) ?? 0;
}

export function writeScrollOffset(key: string, offset: number) {
  if (!Number.isFinite(offset) || offset < 0) return;
  offsets.set(key, offset);
}

/** Which tab a page was left on, so its scroll position means the same thing on return. */
const views = new Map<string, string>();

export function readRememberedView(key: string): string | null {
  return views.get(key) ?? null;
}

export function writeRememberedView(key: string, view: string) {
  views.set(key, view);
}
