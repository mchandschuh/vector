import { defineConfig } from 'vitest/config';
import path from 'path';

// Configuration of `npm run test:unit`. The unit tests use no database, so their
// files run in parallel. `npm test` uses vitest.config.ts, which runs one file
// at a time for the integration tests.
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
    exclude: ['node_modules', 'dist'],
    fileParallelism: true
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  }
});
