/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Identificador único de cada build. Vai embutido no app (`__APP_VERSION__`) e
 * publicado em `/version.json`. Se forem diferentes, o app está velho:
 * `src/app/appUpdate.ts` limpa o cache e recarrega.
 */
const APP_VERSION = new Date().toISOString()

function versionFile(): Plugin {
  return {
    name: 'mv-agenda-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: APP_VERSION }) })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  plugins: [
    react(),
    versionFile(),
    VitePWA({
      registerType: 'autoUpdate',
      // O registro fica em src/app/registerServiceWorker.ts (recarrega ao atualizar).
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Agenda de Aulas',
        short_name: 'Agenda',
        description: 'Reserve suas aulas na academia.',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#000000',
        background_color: '#000000',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Só os arquivos versionados do app ficam guardados (o nome muda a cada build).
        // A PÁGINA (index.html) não entra: toda abertura/refresh busca a versão
        // nova na rede e só usa a cópia guardada sem internet (NetworkFirst abaixo).
        // Chamadas ao Supabase nunca são guardadas: vagas e reservas sempre atuais.
        globPatterns: ['**/*.{js,css,svg,png,woff2}'],
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: { cacheName: 'pages', networkTimeoutSeconds: 5, expiration: { maxEntries: 5 } },
          },
        ],
        cleanupOutdatedCaches: true, // apaga os arquivos de versões anteriores
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
