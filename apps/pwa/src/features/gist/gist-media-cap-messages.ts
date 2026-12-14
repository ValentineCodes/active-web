import { GIST_DRAFT_LIMITS } from '@/config/index';

function gistMediaAtCapMessage(singular: string, plural: string, max: number): string {
  if (max === 1) return `You can only add 1 ${singular}.`;
  return `You can add up to ${max} ${plural}.`;
}

export function gistImageAtCapMessage(): string {
  return gistMediaAtCapMessage('image', 'images', GIST_DRAFT_LIMITS.maxImages);
}

export function gistVideoAtCapMessage(): string {
  return gistMediaAtCapMessage('video', 'videos', GIST_DRAFT_LIMITS.maxVideos);
}

export function gistImagesOverPickMessage(allowedCount: number): string {
  return allowedCount === 1
    ? 'You selected too many images. Choose at most 1 at a time.'
    : `You selected too many images. Choose at most ${allowedCount} at a time.`;
}