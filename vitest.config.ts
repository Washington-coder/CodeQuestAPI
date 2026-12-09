import { defineConfig } from 'vitest/config'
import { loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const fileEnv = loadEnv(mode, process.cwd(), '')
  process.env.DATABASE_URL ??= fileEnv.DATABASE_URL
  process.env.OPENROUTER_API_KEY ??= fileEnv.OPENROUTER_API_KEY
  process.env.OPENROUTER_MODEL ??= fileEnv.OPENROUTER_MODEL
  process.env.OPENROUTER_API_URL ??= fileEnv.OPENROUTER_API_URL
  process.env.OPENROUTER_TIMEOUT_MS ??= fileEnv.OPENROUTER_TIMEOUT_MS

  return {
    test: {
      globals: true,
      environment: 'node',
      include: ['src/**/*.test.ts'],
      exclude: ['**/node_modules/**', '**/*.integration.test.ts'],
      clearMocks: true,
      coverage: {
        provider: 'v8',
        include: ['src/modules/**'],
        exclude: ['**/*.test.ts', 'src/db/**', 'src/env/**'],
      },
    },
  }
})
