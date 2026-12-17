import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Second build for the admin console: its own single bundle next to the customer site in dist/.
export default defineConfig({
  plugins: [react()],
  base: './',
  publicDir: false,
  build: {
    emptyOutDir: false,
    sourcemap: false,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: 'admin.html',
      output: {
        codeSplitting: {
          minSize: 20000,
          groups: [{ name: 'vendor', test: /node_modules/ }],
        },
      },
    },
  },
});
