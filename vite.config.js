import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// mode "e2e": 'firebase/database' diganti RTDB palsu di memori (tests/e2e), supaya tes browser
// tidak butuh akses ke Firebase asli. Build produksi biasa tidak terpengaruh.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: { port: 5173 },
  resolve: {
    alias: mode === 'e2e'
      ? { 'firebase/database': fileURLToPath(new URL('./tests/e2e/fake-firebase-database.js', import.meta.url)) }
      : {},
  },
}));
