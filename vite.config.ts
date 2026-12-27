import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // API local (yt-dlp) roda em server/index.mjs na porta 8787
    proxy: {
      '/api': {
        target: `http://localhost:${process.env.MZ_API_PORT || 8787}`,
        changeOrigin: true,
      },
    },
    // Necessario apenas para o core multi-thread. O core padrao (single thread) roda sem isso.
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
  preview: {
    proxy: {
      '/api': {
        target: `http://localhost:${process.env.MZ_API_PORT || 8787}`,
        changeOrigin: true,
      },
    },
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
  optimizeDeps: {
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'],
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 4096,
  },
});
