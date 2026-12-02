/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** Id do build (vite.config.ts). Comparado com /version.json por src/app/appUpdate.ts. */
declare const __APP_VERSION__: string

interface ImportMetaEnv {
  readonly VITE_DATA_SOURCE?: string
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
