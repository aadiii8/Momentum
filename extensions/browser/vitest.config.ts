import { defineConfig } from 'vitest/config'

export default defineConfig({
  define: { __WEB_PAIRING__: 'true' },
  test: { environment: 'node', include: ['extensions/browser/tests/**/*.test.ts'] },
})
