import { defineConfig } from 'vite';

const buildVersion = process.env.GITHUB_SHA?.slice(0, 7) ?? 'local';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      output: {
        entryFileNames: `assets/${buildVersion}/[name]-[hash].js`,
        chunkFileNames: `assets/${buildVersion}/[name]-[hash].js`,
        assetFileNames: `assets/${buildVersion}/[name]-[hash][extname]`
      }
    }
  }
});
