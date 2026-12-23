import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** The map's helper script: served as .js, which every host sends with the right type and the cache keeps. */
export const scriptNames = { assetFileNames: (a: { names: string[] }) => (a.names[0]?.endsWith('.mjs') ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]') };

export default defineConfig({
  build: { rolldownOptions: { output: scriptNames } },
  // GitHub Pages serves the site under /Hestia/ (set by the deploy workflow).
  base: process.env.HESTIA_BASE ?? '/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Hestia',
        short_name: 'Hestia',
        description: 'Votre arbre généalogique, avec les photos, notes et actes de chacun.',
        lang: 'fr',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        theme_color: '#0d0906',
        background_color: '#0d0906',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // viewer.html included: sharing the tree works offline too.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/viewer\.html$/],
        cleanupOutdatedCaches: true,
        // Parts of the map already seen stay readable without network.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === 'https://tiles.openfreemap.org' && url.pathname === '/planet',
            handler: 'NetworkFirst',
            options: { cacheName: 'map-index', networkTimeoutSeconds: 4, expiration: { maxEntries: 2 } },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://tiles.openfreemap.org' || (url.origin === 'https://data.geopf.fr' && url.pathname === '/wmts'),
            handler: 'CacheFirst',
            options: { cacheName: 'map-tiles', expiration: { maxEntries: 1500, maxAgeSeconds: 90 * 24 * 3600, purgeOnQuotaError: true }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
});
