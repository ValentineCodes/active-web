import type { JSONContent } from '@tiptap/core';

export type GistImageAttrs = {
  localMediaId: string | null;
  localPreviewUri: string | null;
  alt: string | null;
  storagePath: string | null;
};

export type GistVideoAttrs = {
  localMediaId: string | null;
  localPreviewUri: string | null;
  posterUri: string | null;
  posterLocalMediaId: string | null;
  durationMs: number | null;
  storagePath: string | null;
  posterPath: string | null;
};

export type GistDraft = {
  title: string;
  body: JSONContent;
};

export const EMPTY_GIST_BODY: JSONContent = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
};

export function emptyGistDraft(): GistDraft {
  return { title: '', body: EMPTY_GIST_BODY };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStringAttr(value: unknown, nullable: true): string | null;
function parseStringAttr(value: unknown, nullable: false): string;
function parseStringAttr(value: unknown, nullable: boolean): string | null {
  if (value === null || value === undefined) return nullable ? null : '';
  if (typeof value !== 'string') throw new Error('Invalid gist draft: expected string attribute.');
  return value;
}

function parseNumberAttr(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('Invalid gist draft: expected numeric attribute.');
  }
  return value;
}

function parseImageAttrs(attrs: Record<string, unknown>): GistImageAttrs {
  return {
    localMediaId: parseStringAttr(attrs.localMediaId, true),
    localPreviewUri: parseStringAttr(attrs.localPreviewUri, true),
    alt: parseStringAttr(attrs.alt, true),
    storagePath: parseStringAttr(attrs.storagePath, true),
  };
}

function parseVideoAttrs(attrs: Record<string, unknown>): GistVideoAttrs {
  return {
    localMediaId: parseStringAttr(attrs.localMediaId, true),
    localPreviewUri: parseStringAttr(attrs.localPreviewUri, true),
    posterUri: parseStringAttr(attrs.posterUri, true),
    posterLocalMediaId: parseStringAttr(attrs.posterLocalMediaId, true),
    durationMs: parseNumberAttr(attrs.durationMs),
    storagePath: parseStringAttr(attrs.storagePath, true),
    posterPath: parseStringAttr(attrs.posterPath, true),
  };
}

const GIST_INLINE_MARK_TYPES = new Set(['bold', 'italic', 'underline', 'strike', 'link']);

function parseInlineMarks(value: unknown): JSONContent['marks'] | undefined {
  if (!Array.isArray(value)) return undefined;
  const marks: NonNullable<JSONContent['marks']> = [];
  for (const mark of value) {
    if (!isRecord(mark) || typeof mark.type !== 'string') {
      throw new Error('Invalid gist draft: invalid inline mark.');
    }
    if (!GIST_INLINE_MARK_TYPES.has(mark.type)) {
      throw new Error(`Invalid gist draft: unknown mark type "${mark.type}".`);
    }
    if (mark.type === 'link') {
      const attrs = mark.attrs;
      if (!isRecord(attrs) || typeof attrs.href !== 'string' || attrs.href.length === 0) {
        throw new Error('Invalid gist draft: link mark requires href.');
      }
      marks.push({ type: 'link', attrs: { href: attrs.href } });
      continue;
    }
    marks.push({ type: mark.type });
  }
  return marks.length > 0 ? marks : undefined;
}

function parseInlineContent(nodes: unknown[]): JSONContent[] {
  const content: JSONContent[] = [];
  for (const item of nodes) {
    if (!isRecord(item) || item.type !== 'text') {
      throw new Error('Invalid gist draft: paragraph may only contain text.');
    }
    const text = item.text;
    if (typeof text !== 'string') throw new Error('Invalid gist draft: text node missing text.');
    const node: JSONContent = { type: 'text', text };
    const marks = parseInlineMarks(item.marks);
    if (marks) node.marks = marks;
    content.push(node);
  }
  return content;
}

function parseBlockNode(node: Record<string, unknown>): JSONContent {
  const type = node.type;
  if (type === 'paragraph') {
    const raw = node.content;
    const content = Array.isArray(raw) ? parseInlineContent(raw) : [];
    return { type: 'paragraph', content };
  }
  if (type === 'gistImage') {
    const attrs = isRecord(node.attrs) ? parseImageAttrs(node.attrs) : parseImageAttrs({});
    return { type: 'gistImage', attrs };
  }
  if (type === 'gistVideo') {
    const attrs = isRecord(node.attrs) ? parseVideoAttrs(node.attrs) : parseVideoAttrs({});
    return { type: 'gistVideo', attrs };
  }
  throw new Error(`Invalid gist draft: unknown node type "${String(type)}".`);
}

function parseBodyNode(body: unknown): JSONContent {
  if (!isRecord(body) || body.type !== 'doc') {
    throw new Error('Invalid gist draft: body must be a doc node.');
  }
  const raw = body.content;
  if (!Array.isArray(raw)) throw new Error('Invalid gist draft: doc content must be an array.');
  const content = raw.map((node) => {
    if (!isRecord(node)) throw new Error('Invalid gist draft: block must be an object.');
    return parseBlockNode(node);
  });
  if (content.length === 0) {
    return { type: 'doc', content: [{ type: 'paragraph' }] };
  }
  return { type: 'doc', content };
}

export function parseGistDraft(raw: unknown): GistDraft {
  if (!isRecord(raw)) throw new Error('Invalid gist draft: root must be an object.');
  if (typeof raw.title !== 'string') throw new Error('Invalid gist draft: title must be a string.');
  return {
    title: raw.title,
    body: parseBodyNode(raw.body),
  };
}

export function countGistMedia(body: JSONContent): { images: number; videos: number } {
  let images = 0;
  let videos = 0;
  if (body.type !== 'doc' || !Array.isArray(body.content)) return { images, videos };
  for (const block of body.content) {
    if (!isRecord(block)) continue;
    if (block.type === 'gistImage') images += 1;
    if (block.type === 'gistVideo') videos += 1;
  }
  return { images, videos };
}

export function collectBlobUrisFromDraft(draft: GistDraft): string[] {
  const uris: string[] = [];
  const body = draft.body;
  if (body.type !== 'doc' || !Array.isArray(body.content)) return uris;
  for (const block of body.content) {
    if (!isRecord(block) || !isRecord(block.attrs)) continue;
    const preview = block.attrs.localPreviewUri;
    const poster = block.attrs.posterUri;
    if (typeof preview === 'string' && preview.startsWith('blob:')) uris.push(preview);
    if (typeof poster === 'string' && poster.startsWith('blob:')) uris.push(poster);
  }
  return uris;
}