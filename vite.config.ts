import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  base: '/',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
  },
  server: { host: '0.0.0.0', port: 5173 },
  preview: { host: '0.0.0.0', port: 4173 },
  plugins: [
    VitePWA({
      // PRD §7: a new version downloads in the background and takes over on the next launch; no prompts, no mid-play reloads.
      registerType: 'prompt',
      injectRegister: false,
      // Our own small service worker (src/sw.ts); the plugin injects the precache list.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      manifest: {
        id: '/',
        name: 'Lis',
        short_name: 'Lis',
        description: 'A fox catches the farmer\'s runaway hens and brings back exactly the number asked for. Works offline.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'landscape',
        background_color: '#2f5a2a',
        theme_color: '#2f5a2a',
        categories: ['games', 'kids'],
        lang: 'en',
        // Placeholder icons (tools/placeholder-icons.ts); the final ones come with the UI art (task T12).
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: {
        // PRD §7: everything needed to play is stored on the first visit: the generated art (assets/gen/**, D30), the
        // voice clips (assets/voice/**, D48) and a font, whichever format it comes in. The manifest's screenshots
        // are only for install dialogs. `npm run size` (tools/check-size.ts) fails the build if a built file is left
        // out or the first download passes 10 MB (task T16).
        globPatterns: ['**/*.{js,css,html,png,json,webmanifest,m4a,woff2,ttf,fnt,xml}'],
        globIgnores: ['sw.js', 'screenshots/**'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
});
