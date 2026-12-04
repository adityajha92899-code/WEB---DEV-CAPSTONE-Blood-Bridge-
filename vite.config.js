import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In dev, /api (including the live event stream) is proxied to the Express server
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': { target: 'http://localhost:4001', changeOrigin: true } } },
});
