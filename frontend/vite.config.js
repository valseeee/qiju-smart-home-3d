import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const api = process.env.QIJU_DEV_API || 'http://127.0.0.1:8765';
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': api, '/ws': { target: api, ws: true } } },
  build: { chunkSizeWarningLimit: 900, rollupOptions: { output: {
    manualChunks(id) {
      if (id.includes('/node_modules/three/')) return 'three';
      if (id.includes('/node_modules/@react-three/')) return 'fiber';
    }
  } } }
});
