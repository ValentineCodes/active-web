import type { JSONContent } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export type GistHeroMedia = {
  attachment_path: string | null;
  video_path: string | null;
  video_poster_path: string | null;
  video_duration_ms: number | null;
};

function heroFromImageBlock(attrs: Record<string, unknown>): GistHeroMedia | null {
  const path = attrs.storagePath;
  if (typeof path !== 'string' || path.length === 0) return null;
  return {
    attachment_path: path,
    video_path: null,
    video_poster_path: null,
    video_duration_ms: null,
  };
}

function heroFromVideoBlock(attrs: Record<string, unknown>): GistHeroMedia | null {
  const path = attrs.storagePath;
  if (typeof path !== 'string' || path.length === 0) return null;
  const poster = attrs.posterPath;
  const duration = attrs.durationMs;
  return {
    attachment_path: null,
    video_path: path,
    video_poster_path: typeof poster === 'string' ? poster : null,
    video_duration_ms: typeof duration === 'number' ? duration : null,
  };
}

const emptyHero = (): GistHeroMedia => ({
  attachment_path: null,
  video_path: null,
  video_poster_path: null,
  video_duration_ms: null,
});

/** Doc position of the default cover block when no node has `isCover` (first image, else first video). */
export function gistImplicitCoverMediaPos(doc: PmNode): number | null {
  let hasExplicitCover = false;
  let firstImagePos: number | null = null;
  let firstVideoPos: number | null = null;

  doc.descendants((node, pos) => {
    if (node.type.name !== 'gistImage' && node.type.name !== 'gistVideo') return;
    if (node.attrs.isCover === true) hasExplicitCover = true;
    if (node.type.name === 'gistImage' && firstImagePos === null) firstImagePos = pos;
    if (node.type.name === 'gistVideo' && firstVideoPos === null) firstVideoPos = pos;
  });

  if (hasExplicitCover) return null;
  return firstImagePos ?? firstVideoPos;
}

export function heroMediaFromBody(body: JSONContent): GistHeroMedia {
  if (body.type !== 'doc' || !Array.isArray(body.content)) {
    return emptyHero();
  }

  for (const block of body.content) {
    if (!isRecord(block) || !isRecord(block.attrs)) continue;
    if (block.attrs.isCover !== true) continue;
    if (block.type === 'gistImage') {
      const hero = heroFromImageBlock(block.attrs);
      if (hero) return hero;
    }
    if (block.type === 'gistVideo') {
      const hero = heroFromVideoBlock(block.attrs);
      if (hero) return hero;
    }
  }

  let attachment_path: string | null = null;
  for (const block of body.content) {
    if (!isRecord(block) || !isRecord(block.attrs) || block.type !== 'gistImage') continue;
    if (!attachment_path) {
      const path = block.attrs.storagePath;
      if (typeof path === 'string') attachment_path = path;
    }
  }
  for (const block of body.content) {
    if (!isRecord(block) || !isRecord(block.attrs) || block.type !== 'gistVideo') continue;
    if (!attachment_path) {
      const hero = heroFromVideoBlock(block.attrs);
      if (hero) return hero;
    }
  }
  if (attachment_path) {
    return {
      attachment_path,
      video_path: null,
      video_poster_path: null,
      video_duration_ms: null,
    };
  }
  return emptyHero();
}