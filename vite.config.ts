import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { attachLan, cloudHost } from './server/lan.js';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'hurricane-lan',
      configureServer({ httpServer }) {
        if (httpServer) attachLan(httpServer);
      },
      configurePreviewServer({ httpServer }) {
        attachLan(httpServer);
      },
    },
  ],
  server: {
    host: '127.0.0.1',
    allowedHosts: [cloudHost()].filter(Boolean),
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${Number(process.env.PORT) || 8787}`,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
