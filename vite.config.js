
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/meisei.ai/',
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: { '/api': 'http://localhost:3000' }
  }
});
