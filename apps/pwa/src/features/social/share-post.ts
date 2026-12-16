import { copyTextToClipboard, copyTextToClipboardSync } from '@/lib/copy-to-clipboard';

export type PostShareEntity = 'request' | 'project' | 'gist';

export function postSharePath(entity: PostShareEntity, entityId: string): string {
  if (entity === 'request') return `/request/${entityId}`;
  if (entity === 'gist') return `/gist/${entityId}`;
  return `/project/${entityId}`;
}

export function postShareUrl(entity: PostShareEntity, entityId: string): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://active.app';
  return `${origin}${postSharePath(entity, entityId)}`;
}

export function copyPostShareUrlSync(entity: PostShareEntity, entityId: string): boolean {
  return copyTextToClipboardSync(postShareUrl(entity, entityId));
}

export async function copyPostShareUrl(
  entity: PostShareEntity,
  entityId: string,
): Promise<boolean> {
  const url = postShareUrl(entity, entityId);
  if (copyTextToClipboardSync(url)) return true;
  return copyTextToClipboard(url);
}

export async function sharePostListing(options: {
  entity: PostShareEntity;
  entityId: string;
  title: string;
  onCopied?: () => void;
}): Promise<void> {
  const url = postShareUrl(options.entity, options.entityId);
  const shareData = { title: options.title, url };
  const hasWebShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  if (hasWebShare) {
    try {
      await navigator.share(shareData);
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
    }
  } else if (copyPostShareUrlSync(options.entity, options.entityId)) {
    options.onCopied?.();
    return;
  }

  const copied = await copyPostShareUrl(options.entity, options.entityId);
  if (!copied) {
    throw new Error('Could not copy link');
  }
  options.onCopied?.();
}