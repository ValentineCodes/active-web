/** Dev-server prefix that proxies to the local Supabase API (see vite.config.ts). */
export const DEV_SUPABASE_PROXY_PREFIX = '/__supabase';

function configuredSupabaseUrl(): string {
  return import.meta.env.VITE_PUBLIC_SUPABASE_URL?.trim() ?? '';
}

function configuredSupabaseAnonKey(): string {
  return import.meta.env.VITE_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';
}

function isPrivateHostname(hostname: string): boolean {
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1') return true;
  if (hostname.startsWith('192.168.') || hostname.startsWith('10.')) return true;
  const match = /^172\.(\d+)\./.exec(hostname);
  if (!match) return false;
  const second = Number(match[1]);
  return second >= 16 && second <= 31;
}

function isLocalSupabaseUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' && isPrivateHostname(parsed.hostname);
  } catch {
    return false;
  }
}

export function resolveSupabaseUrl(input: {
  isProd: boolean;
  configuredUrl: string;
  pageHostname: string | null;
  pageOrigin?: string | null;
}): string {
  const configured = input.configuredUrl.trim().replace(/\/$/, '');
  const pageIsPublic =
    !input.isProd &&
    Boolean(input.pageHostname) &&
    Boolean(input.pageOrigin) &&
    !isPrivateHostname(input.pageHostname!);
  const targetsLocalApi = configured === '' || isLocalSupabaseUrl(configured);

  if (pageIsPublic && targetsLocalApi) {
    return `${input.pageOrigin}${DEV_SUPABASE_PROXY_PREFIX}`;
  }
  if (!input.isProd && targetsLocalApi && input.pageHostname && isPrivateHostname(input.pageHostname)) {
    if (input.pageHostname === 'localhost' || input.pageHostname === '::1') {
      return 'http://127.0.0.1:54321';
    }
    return `http://${input.pageHostname}:54321`;
  }
  if (configured) {
    return configured;
  }
  if (!input.isProd && input.pageHostname) {
    return `http://${input.pageHostname}:54321`;
  }
  return configured;
}

/** Signed URLs and other JSON from local Kong still point at the LAN API. */
export function rewriteDevSupabaseBody(body: string, proxyBase: string): string {
  return body.replace(
    /https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+):54321/g,
    proxyBase,
  );
}

function activeSupabaseUrl(): string {
  return resolveSupabaseUrl({
    isProd: import.meta.env.PROD,
    configuredUrl: configuredSupabaseUrl(),
    pageHostname: typeof window !== 'undefined' ? window.location.hostname : null,
    pageOrigin: typeof window !== 'undefined' ? window.location.origin : null,
  });
}

export const env = {
  get supabaseUrl() {
    return activeSupabaseUrl();
  },
  get supabaseAnonKey() {
    return configuredSupabaseAnonKey();
  },
};