import { describe, expect, it } from 'vitest';

import { countGistMedia, emptyGistDraft, parseGistDraft } from '@/features/gist/document-schema';

describe('parseGistDraft', () => {
  it('parses a minimal valid draft', () => {
    const draft = parseGistDraft({
      title: 'Hello',
      body: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Body copy' }] },
          {
            type: 'gistImage',
            attrs: {
              localMediaId: 'media-1',
              localPreviewUri: 'blob:img',
              alt: null,
              storagePath: null,
            },
          },
        ],
      },
    });
    expect(draft.title).toBe('Hello');
    expect(countGistMedia(draft.body)).toEqual({ images: 1, videos: 0 });
  });

  it('rejects unknown node types', () => {
    expect(() =>
      parseGistDraft({
        title: '',
        body: { type: 'doc', content: [{ type: 'heading', content: [] }] },
      }),
    ).toThrow(/unknown node type/i);
  });

  it('defaults empty doc to a paragraph', () => {
    const draft = parseGistDraft({ title: 'T', body: { type: 'doc', content: [] } });
    expect(draft.body.content).toEqual([{ type: 'paragraph' }]);
    expect(emptyGistDraft().title).toBe('');
  });

  it('parses list blocks in the body', () => {
    const draft = parseGistDraft({
      title: 'Lists',
      body: {
        type: 'doc',
        content: [
          {
            type: 'gistDashList',
            content: [
              {
                type: 'listItem',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Dash item' }] }],
              },
            ],
          },
          {
            type: 'orderedList',
            content: [
              {
                type: 'listItem',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'One' }] }],
              },
            ],
          },
        ],
      },
    });
    expect(draft.body.content?.[0]?.type).toBe('gistDashList');
    expect(draft.body.content?.[1]?.type).toBe('orderedList');
  });
});