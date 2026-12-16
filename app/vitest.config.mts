import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['test/**/*.test.{ts,tsx}'],
          exclude: ['test/**/*.db.test.ts', 'test/**/*.e2e.test.ts'],
          setupFiles: ['test/screens/setup.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'db',
          include: ['test/**/*.db.test.ts'],
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
      {
        extends: true,
        test: {
          name: 'e2e',
          include: ['test/**/*.e2e.test.ts'],
          testTimeout: 60_000,
          hookTimeout: 30_000,
          setupFiles: ['test/e2e/forge-runtime.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/shared/**', 'src/features/**', 'src/platform/**'],
      exclude: ['**/*-port.ts', 'src/platform/atlassian/product-ports.ts'],
      reporter: ['text-summary'],
      thresholds: { lines: 95, statements: 95, functions: 95, branches: 90 },
    },
  },
})
