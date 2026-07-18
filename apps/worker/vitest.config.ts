import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/__tests__/**/*.test.ts'],
    // Real-ffmpeg integration tests spawn subprocesses and are slower/less
    // hermetic — they live behind `pnpm test:integration` (vitest.integration.config.ts)
    // instead, so the default `pnpm test` stays fast and doesn't require ffmpeg on PATH.
    exclude: ['**/node_modules/**', 'src/__tests__/**/*.integration.test.ts'],
  },
});
