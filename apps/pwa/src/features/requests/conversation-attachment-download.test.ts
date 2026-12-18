import { describe, expect, it, vi } from 'vitest';

import { blobToObjectUrl, downloadSignedUrlToBlob } from '@/features/requests/conversation-attachment-download';

describe('downloadSignedUrlToBlob', () => {
  it('rejects incomplete payloads smaller than Content-Length', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3]));
        controller.close();
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        headers: {
          get: (name: string) => (name === 'Content-Length' ? '10' : 'video/mp4'),
        },
        body,
      }),
    );

    const progress: Array<number | null> = [];
    await expect(
      downloadSignedUrlToBlob(
        'https://example.com/video',
        (fraction) => progress.push(fraction),
        new AbortController().signal,
        { fileName: 'clip.mp4', mimeType: 'video/mp4', fileSize: 10 },
      ),
    ).rejects.toThrow('Download incomplete');

    vi.unstubAllGlobals();
  });

  it('completes when streamed bytes match Content-Length', async () => {
    const payload = new Uint8Array([4, 5, 6, 7]);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(payload);
        controller.close();
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        headers: {
          get: (name: string) =>
            name === 'Content-Length' ? String(payload.byteLength) : 'video/mp4',
        },
        body,
      }),
    );

    const blob = await downloadSignedUrlToBlob(
      'https://example.com/video',
      () => undefined,
      new AbortController().signal,
      { fileName: 'clip.mp4', mimeType: 'video/mp4', fileSize: payload.byteLength },
    );

    expect(blob.size).toBe(payload.byteLength);
    expect(blob.type).toBe('video/mp4');
    vi.unstubAllGlobals();
  });

  it('re-types video blobs when Content-Length is missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        headers: {
          get: () => null,
        },
        body: null,
        blob: async () => new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'application/octet-stream' }),
      }),
    );

    const blob = await downloadSignedUrlToBlob(
      'https://example.com/video',
      () => undefined,
      new AbortController().signal,
      { fileName: 'clip.mp4', mimeType: 'video/mp4', fileSize: 4 },
    );

    expect(blob.type).toBe('video/mp4');
    expect(blob.size).toBe(4);
    vi.unstubAllGlobals();
  });
});

describe('blobToObjectUrl', () => {
  it('creates blob urls for video bytes', () => {
    const url = blobToObjectUrl(new Blob([new Uint8Array([1])], { type: 'video/mp4' }));
    expect(url.startsWith('blob:')).toBe(true);
    URL.revokeObjectURL(url);
  });
});