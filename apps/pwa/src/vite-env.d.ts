/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PUBLIC_SUPABASE_URL: string;
  readonly VITE_PUBLIC_SUPABASE_ANON_KEY: string;
  readonly VITE_PUBLIC_VAPID_PUBLIC_KEY: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '@primer/octicons' {
  type OcticonHeight = {
    toSVG: (options?: { width?: number; height?: number }) => string;
  };

  const octicons: Record<
    string,
    {
      toSVG: (options?: { width?: number; height?: number }) => string;
      heights: Record<string, OcticonHeight>;
    }
  >;

  export = octicons;
}