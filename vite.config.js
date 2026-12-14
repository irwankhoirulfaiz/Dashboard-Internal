import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: { port: 5173 },
  resolve: {
    alias: mode === 'e2e'
      ? { 'firebase/database': fileURLToPath(new URL('./tests/e2e/fake-firebase-database.js', import.meta.url)) }
      : {},
  },
}));
