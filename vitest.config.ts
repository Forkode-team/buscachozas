import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  // Same JSX transform as Next.js, so component tests need no React import.
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'node',
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
