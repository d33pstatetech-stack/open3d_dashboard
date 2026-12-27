import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { localFixturesPlugin } from './vite-plugin-local-fixtures.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '..');

/**
 * The mock API is opt-in and never a silent fallback: it is installed only when
 * `VITE_API_MOCK=1` is set for this process.
 */


export default defineConfig(({ mode }) => ({
  plugins: [react(), localFixturesPlugin({ mockEnabled: (process.env.VITE_API_MOCK ?? loadEnv(mode, here, 'VITE_').VITE_API_MOCK) === '1' })],
  resolve: {
    alias: {
      '@': path.resolve(here, 'src'),
      // shared/contract.ts is a frozen, read-only import (specs/01 Â§4).
      '@shared': path.resolve(projectRoot, 'shared'),
    },
  },
  server: {
    port: 5173,
    // specs/01 Â§3: API on 4317, Vite dev server proxies /api.
    proxy: {
      '/api': { target: 'http://127.0.0.1:4317', changeOrigin: false },
    },
    fs: { allow: [here, path.resolve(projectRoot, 'shared')] },
  },
  preview: { port: 4173 },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
  },
}));
