import path from 'node:path';
import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { serwist } from '@serwist/vite';
import { defineConfig, loadEnv } from 'vite';

import { DEV_SUPABASE_PROXY_PREFIX } from './src/lib/env.ts';

const configDir = path.dirname(fileURLToPath(import.meta.url));
const monorepoRoot = path.join(configDir, '../..');

export default defineConfig(({ mode }) => {
  const env = {
    ...loadEnv(mode, monorepoRoot, ''),
    ...loadEnv(mode, configDir, ''),
  };

  const supabaseUrl =
    env.VITE_PUBLIC_SUPABASE_URL?.trim() ||
    env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    env.EXPO_PUBLIC_SUPABASE_URL?.trim() ||
    '';
  const supabaseAnonKey =
    env.VITE_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    '';
  const vapidPublicKey = env.VITE_PUBLIC_VAPID_PUBLIC_KEY?.trim() || '';
  const supabaseProxyTarget = (() => {
    try {
      const parsed = new URL(supabaseUrl);
      if (parsed.port === '54321') return 'http://127.0.0.1:54321';
    } catch {
      // Unset local URL. The dev proxy still forwards to the API on this machine.
    }
    return supabaseUrl || 'http://127.0.0.1:54321';
  })();

  return {
    envDir: configDir,
    plugins: [
      react(),
      tailwindcss(),
      serwist({
        swSrc: 'src/sw.ts',
        swDest: 'sw.js',
        globDirectory: 'dist',
        injectionPoint: 'self.__SW_MANIFEST',
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(configDir, './src'),
      },
    },
    define: {
      'import.meta.env.VITE_PUBLIC_SUPABASE_URL': JSON.stringify(supabaseUrl),
      'import.meta.env.VITE_PUBLIC_SUPABASE_ANON_KEY': JSON.stringify(supabaseAnonKey),
      'import.meta.env.VITE_PUBLIC_VAPID_PUBLIC_KEY': JSON.stringify(vapidPublicKey),
    },
    server: {
      port: 3002,
      host: '0.0.0.0',
      strictPort: true,
      allowedHosts: true,
      proxy: {
        [DEV_SUPABASE_PROXY_PREFIX]: {
          target: supabaseProxyTarget,
          changeOrigin: true,
          ws: true,
          rewrite: (requestPath) => requestPath.replace(new RegExp(`^${DEV_SUPABASE_PROXY_PREFIX}`), ''),
        },
      },
    },
    preview: {
      port: 3002,
      host: '0.0.0.0',
      strictPort: true,
    },
    build: {
      outDir: 'dist',
      sourcemap: true,
    },
  };
});