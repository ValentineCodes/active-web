function configuredSupabaseUrl(): string {
  return import.meta.env.VITE_PUBLIC_SUPABASE_URL?.trim() ?? '';
}

function configuredSupabaseAnonKey(): string {
  return import.meta.env.VITE_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';
}

export function resolveSupabaseUrl(input: {
  isProd: boolean;
  configuredUrl: string;
  pageHostname: string | null;
}): string {
  if (!input.isProd && input.pageHostname) {
    return `http://${input.pageHostname}:54321`;
  }
  return input.configuredUrl;
}

function activeSupabaseUrl(): string {
  return resolveSupabaseUrl({
    isProd: import.meta.env.PROD,
    configuredUrl: configuredSupabaseUrl(),
    pageHostname: typeof window !== 'undefined' ? window.location.hostname : null,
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