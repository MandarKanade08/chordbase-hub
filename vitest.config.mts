import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'],
    testTimeout: 20_000,
    // Each database test file boots its own PGlite and applies every migration; with dozens of
    // files running side by side that can exceed the 10 s default on a busy machine.
    hookTimeout: 60_000,
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html'],
      // Domain layer gate (spec 06): lib + feature services. Integration shims are excluded.
      include: [
        'src/lib/**/*.ts',
        'src/features/**/{service,setlist,performance,plays,stats,sheet,import,import-file,import-match,import-review}.ts',
        'src/config/**/*.ts',
      ],
      exclude: [
        '**/*.test.ts',
        'src/lib/db/client.ts',
        'src/lib/db/index.ts',
        'src/lib/db/types.ts',
      ],
      thresholds: { lines: 90, branches: 90, functions: 90, statements: 90 },
    },
  },
});
