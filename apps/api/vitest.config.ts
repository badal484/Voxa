import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 15_000,
    env: {
      DATABASE_URL:
        process.env.DATABASE_URL_TEST ?? 'postgres://voxa:voxa@localhost:5432/voxa_test',
      REDIS_URL: process.env.REDIS_URL_TEST ?? 'redis://localhost:6379/15',
    },
  },
});
