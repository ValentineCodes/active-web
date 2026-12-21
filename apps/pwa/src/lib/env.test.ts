import { describe, expect, it } from 'vitest';

import { rewriteDevSupabaseBody, resolveSupabaseUrl } from '@/lib/env';

describe('resolveSupabaseUrl', () => {
  it('uses the page LAN address for local supabase when the configured IP is stale', () => {
    expect(
      resolveSupabaseUrl({
        isProd: false,
        configuredUrl: 'http://192.168.1.8:54321',
        pageHostname: '192.168.1.4',
        pageOrigin: 'http://192.168.1.4:3002',
      }),
    ).toBe('http://192.168.1.4:54321');
  });

  it('uses loopback for local supabase when the page is localhost', () => {
    expect(
      resolveSupabaseUrl({
        isProd: false,
        configuredUrl: 'http://192.168.1.8:54321',
        pageHostname: 'localhost',
        pageOrigin: 'http://localhost:3002',
      }),
    ).toBe('http://127.0.0.1:54321');
  });

  it('falls back to page hostname when dev url is unset', () => {
    expect(
      resolveSupabaseUrl({
        isProd: false,
        configuredUrl: '',
        pageHostname: 'localhost',
      }),
    ).toBe('http://127.0.0.1:54321');
  });

  it('uses configured url in production', () => {
    expect(
      resolveSupabaseUrl({
        isProd: true,
        configuredUrl: 'https://api.example.com',
        pageHostname: 'localhost',
        pageOrigin: 'http://localhost:3002',
      }),
    ).toBe('https://api.example.com');
  });

  it('proxies local supabase through the page origin on a public tunnel', () => {
    expect(
      resolveSupabaseUrl({
        isProd: false,
        configuredUrl: 'http://192.168.1.12:54321',
        pageHostname: 'bonsai-cruelty-undercoat.ngrok-free.dev',
        pageOrigin: 'https://bonsai-cruelty-undercoat.ngrok-free.dev',
      }),
    ).toBe('https://bonsai-cruelty-undercoat.ngrok-free.dev/__supabase');
  });

  it('keeps a hosted supabase url when the page is on a public tunnel', () => {
    expect(
      resolveSupabaseUrl({
        isProd: false,
        configuredUrl: 'https://api.example.com',
        pageHostname: 'bonsai-cruelty-undercoat.ngrok-free.dev',
        pageOrigin: 'https://bonsai-cruelty-undercoat.ngrok-free.dev',
      }),
    ).toBe('https://api.example.com');
  });

  it('rewrites local supabase urls inside json to the tunnel proxy', () => {
    expect(
      rewriteDevSupabaseBody(
        'http://192.168.1.12:54321/storage/v1/object/sign/a',
        'https://bonsai-cruelty-undercoat.ngrok-free.dev/__supabase',
      ),
    ).toBe('https://bonsai-cruelty-undercoat.ngrok-free.dev/__supabase/storage/v1/object/sign/a');
  });
});