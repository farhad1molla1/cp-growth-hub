import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/auth-emulator/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20000,
    hookTimeout: 20000,
    pool: 'forks',
    fileParallelism: false,
    maxWorkers: 1,
  },
});
