import { describe, expect, it } from 'vitest';

import { resolveSupabaseUrl } from '@/lib/env';

describe('resolveSupabaseUrl', () => {
  it('uses VITE_PUBLIC_SUPABASE_URL in local dev when set', () => {
    expect(
      resolveSupabaseUrl({
        isProd: false,
        configuredUrl: 'http://192.168.1.3:54321',
        pageHostname: '192.168.1.6',
      }),
    ).toBe('http://192.168.1.3:54321');
  });

  it('falls back to page hostname when dev url is unset', () => {
    expect(
      resolveSupabaseUrl({
        isProd: false,
        configuredUrl: '',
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