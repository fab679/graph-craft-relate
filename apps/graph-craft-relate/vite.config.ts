import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Browser calls /relate/* and Vite forwards it to `relate serve` (avoids CORS/auth hassles).
// Override with RELATE_URL. In-browser targets (:memory:, opfs:name) need no server at all.
const proxy = { '/relate': { target: process.env.RELATE_URL || 'http://localhost:7474', changeOrigin: true, rewrite: (p: string) => p.replace(/^\/relate/, '') } };
export default defineConfig({
  plugins: [react()],
  server: { proxy, port: 5174 },
  preview: { proxy },
  worker: { format: 'es' },
});
