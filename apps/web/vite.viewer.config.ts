import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Puts the whole app in one HTML file: the page the family opens, the tree inside it. */
const oneFile = (): Plugin => ({
  name: 'hestia-one-file',
  apply: 'build',
  closeBundle() {
    const dir = at('./dist-viewer');
    const read = (href: string) => readFileSync(`${dir}/${href.replace(/^\.?\//, '')}`, 'utf8');
    let scripts = '';
    const html = readFileSync(`${dir}/index.html`, 'utf8')
      .replace(/<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*>\s*/g, '')
      .replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href: string) => `<style>${read(href).replace(/<\/style/gi, '<\\/style')}</style>`)
      .replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>\s*/g, (_, src: string) => {
        scripts += `<script type="module">${read(src).replace(/<\/script/gi, '<\\/script')}</script>\n`;
        return '';
      })
      // After the data, which it reads as it starts.
      .replace('</body>', () => `${scripts}</body>`);
    writeFileSync(at('./public/viewer.html'), html);
    rmSync(dir, { recursive: true });
  },
});

export default defineConfig({
  base: './',
  publicDir: false,
  define: { 'import.meta.env.VITE_ONE_FILE': '"1"' },
  resolve: { alias: { 'virtual:pwa-register': at('./src/no-pwa.ts') } },
  plugins: [react(), tailwindcss(), oneFile()],
  build: {
    outDir: 'dist-viewer',
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    modulePreload: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
