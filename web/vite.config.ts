import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// In development, /api and the Socket.io connection are proxied to the API server.
const target = process.env.VITE_PROXY_TARGET ?? 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': { target, changeOrigin: true },
      '/socket.io': { target, ws: true, changeOrigin: true },
    },
  },
});
