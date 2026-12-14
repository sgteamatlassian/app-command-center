import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// Custom UI is served from a relative path inside the Forge iframe, so assets must use base './'.
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: { '@shared': path.resolve(__dirname, '../../src/shared') },
  },
  build: { outDir: 'build', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: { port: 3000 },
});
