import { defineConfig } from 'vite';

// Static build → web/dist. `public/` (data/, media/, fonts/, config.js) is copied as-is, so dist/data/*.json and dist/media/** exist.
export default defineConfig({
  base: './',
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', sourcemap: false },
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
});
