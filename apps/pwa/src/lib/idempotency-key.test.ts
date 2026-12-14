import { describe, expect, it } from 'vitest';

import { createIdempotencyKey, generateUuidV4 } from '@/lib/idempotency-key';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('generateUuidV4', () => {
  it('returns a uuid v4 string when randomUUID is unavailable', () => {
    const original = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: { getRandomValues: (bytes: Uint8Array) => original?.getRandomValues?.(bytes) },
    });
    try {
      const id = generateUuidV4();
      expect(id).toMatch(UUID_V4);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { configurable: true, value: original });
    }
  });

  it('prefixes idempotency keys', () => {
    const key = createIdempotencyKey('gist');
    expect(key.startsWith('gist-')).toBe(true);
    expect(key.slice('gist-'.length)).toMatch(UUID_V4);
  });
});