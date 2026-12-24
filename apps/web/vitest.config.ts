import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      setupFiles: ['./test/setup.ts'],
      css: false,
      restoreMocks: true,
      // С Vitest 4 restoreMocks возвращает только шпионов, а vi.fn() помнит вызовы прошлого теста
      mockReset: true,
    },
  }),
);
