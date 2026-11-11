import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts', 'modules/**/tests/**/*.test.ts'],
    exclude: ['node_modules', 'dist'],
    // Integration tests share a single PostgreSQL database, so test files must
    // run sequentially to avoid cross-suite data races (e.g. one suite
    // truncating tables while another is mid-migration).
    fileParallelism: false,

    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules',
        'dist',
        '**/*.config.ts',
        '**/*.test.ts',
        'tests/**'
      ]
    }
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  }
});