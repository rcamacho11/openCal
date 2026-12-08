// Builds the SD card installer's page into installer/dist for Tauri (installer/src-tauri).
// The wall's build (vite.config.js) never includes it.
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [svelte()],
  // Tauri loads the files from disk, so paths are relative.
  base: './',
  server: { host: '127.0.0.1', port: 5174, strictPort: true },
  build: {
    outDir: fileURLToPath(new URL('../installer/dist', import.meta.url)),
    emptyOutDir: true,
    rollupOptions: { input: fileURLToPath(new URL('installer.html', import.meta.url)) }
  }
});
