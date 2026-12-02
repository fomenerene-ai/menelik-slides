import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// base relative : fonctionne à la racine comme sous /menelik-slides/ (GitHub Pages).
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: { port: 5176, strictPort: true },
  preview: { port: 4176, strictPort: true },
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    environment: 'node',
  },
});
