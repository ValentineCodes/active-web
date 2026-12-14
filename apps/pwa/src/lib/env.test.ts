import { describe, expect, it } from 'vitest';

import { resolveSupabaseUrl } from '@/lib/env';

describe('resolveSupabaseUrl', () => {
  it('uses page hostname for local dev', () => {
    expect(
      resolveSupabaseUrl({
        isProd: false,
        configuredUrl: 'http://192.168.1.27:54321',
        pageHostname: 'localhost',
      }),
    ).toBe('http://localhost:54321');
  });

  it('uses configured url in production', () => {
    expect(
      resolveSupabaseUrl({
        isProd: true,
        configuredUrl: 'https://api.example.com',
        pageHostname: 'localhost',
      }),
    ).toBe('https://api.example.com');
  });
});