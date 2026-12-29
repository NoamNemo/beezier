import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** The WOFF2 library exports itself in Node only; browsers need the same line. */
const woff2InBrowsers = () => ({
  name: 'woff2-in-browsers',
  transform(code: string, id: string) { return /wawoff2[\\/]build[\\/]\w+_binding\.js/.test(id) ? { code: `${code}\n;module.exports = Module;`, map: null } : undefined; },
});
export default defineConfig({
  // Relative addresses, so the app works in any folder (GitHub Pages serves it from /<repository>/).
  base: './',
  resolve: { alias: { 'opentype.js': fileURLToPath(new URL('./node_modules/opentype.js/dist/opentype.mjs', import.meta.url)) } },
  worker: { format: 'es', plugins: () => [woff2InBrowsers()] },
  optimizeDeps: { include: ['wawoff2/compress', 'wawoff2/decompress'], rolldownOptions: { plugins: [woff2InBrowsers()] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  plugins: [woff2InBrowsers(), react(), VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['bee.svg', 'bee-apple.png', 'starters/*.json'],
    workbox: { globPatterns: ['**/*.{js,css,html,wasm,json,svg,png,woff2,txt}'], maximumFileSizeToCacheInBytes: 6_000_000 },
    manifest: {
      name: 'Beezier font maker', short_name: 'Beezier', description: 'Draw, trace or write letters and turn them into a real font. Free, open source and offline.',
      theme_color: '#ffffff', background_color: '#ffffff', display: 'standalone', start_url: './', scope: './',
      icons: [{ src: 'bee-192.png', sizes: '192x192', type: 'image/png' }, { src: 'bee-512.png', sizes: '512x512', type: 'image/png' }, { src: 'bee-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    },
  })],
});
