import {defineConfig} from 'vitest/config';

// このリポジトリはブラウザ向けバンドルを持たないため、Vite はテスト設定のホストとして使う。
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
