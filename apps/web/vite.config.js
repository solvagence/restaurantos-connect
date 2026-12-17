import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  // `pnpm dev` proxies the API (Node server, or wrangler dev, on 8787) for local work
  server: {
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', ws: true, changeOrigin: false },
      '/media': { target: 'http://127.0.0.1:8787' },
    },
  },
  build: {
    sourcemap: false, // never ship source maps
    assetsInlineLimit: 0,
    reportCompressedSize: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          minSize: 20000,
          groups: [{ name: 'vendor', test: /node_modules/ }],
        },
      },
    },
  },
});
