import { createClient } from '@supabase/supabase-js';

import { DEV_SUPABASE_PROXY_PREFIX, env, rewriteDevSupabaseBody } from '@/lib/env';
import { browserSessionStorage } from '@/lib/supabase/session-storage';

function devProxyFetch(proxyBase: string): typeof fetch {
  return async (input, init) => {
    const response = await fetch(input, init);
    const type = response.headers.get('content-type') ?? '';
    if (!type.includes('json') && !type.includes('text/plain')) return response;

    const body = await response.text();
    const rewritten = rewriteDevSupabaseBody(body, proxyBase);
    const headers = new Headers(response.headers);
    headers.delete('content-length');
    return new Response(rewritten, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  };
}

const supabaseUrl = env.supabaseUrl;
const usesDevProxy = supabaseUrl.endsWith(DEV_SUPABASE_PROXY_PREFIX);

export const supabase = createClient(supabaseUrl, env.supabaseAnonKey, {
  auth: {
    storage: browserSessionStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
  global: usesDevProxy ? { fetch: devProxyFetch(supabaseUrl) } : undefined,
});

export function bindSupabaseAuthLifecycle() {
  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      void supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  };

  document.addEventListener('visibilitychange', onVisibility);
  if (document.visibilityState === 'visible') {
    void supabase.auth.startAutoRefresh();
  }

  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    supabase.auth.stopAutoRefresh();
  };
}
