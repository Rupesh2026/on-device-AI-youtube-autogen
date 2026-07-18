import { defineConfig } from 'vitest/config';

// Real-ffmpeg integration tests — spawns actual ffmpeg/ffprobe subprocesses to
// verify assembleVideo produces output whose duration matches the target.
// Requires ffmpeg + ffprobe on PATH (or FFMPEG_PATH/FFPROBE_PATH set). Kept
// separate from the default `pnpm test` config so CI without ffmpeg installed
// isn't broken by it.
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/__tests__/**/*.integration.test.ts'],
    testTimeout: 60_000,
  },
});
