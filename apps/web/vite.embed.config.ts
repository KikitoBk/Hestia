import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { scriptNames } from './vite.config';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/**
 * Hestia for the app that hosts it (src/data/host.ts): plain files to serve
 * from any folder, without a service worker or icons of its own.
 */
export default defineConfig({
  base: './',
  publicDir: false,
  resolve: { alias: { 'virtual:pwa-register': at('./src/no-pwa.ts') } },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'hestia-embed',
      transformIndexHtml: { order: 'pre', handler: (html) => html.replace(/<link rel="(?:icon|apple-touch-icon)"[^>]*>\s*/g, '') },
      closeBundle: () => copyFileSync(at('./public/viewer.html'), at('./dist-embed/viewer.html')),
    },
  ],
  build: { outDir: 'dist-embed', emptyOutDir: true, rolldownOptions: { output: scriptNames } },
});
