import { randomUUID } from 'node:crypto'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// A new ID per build also catches redeployments of the same commit with different configuration.
const build = {
  buildId: randomUUID(),
  revision: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? 'local',
  builtAt: new Date().toISOString(),
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'riffmancer-build-info',
      apply: 'build',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'riffmancer-version.json', source: JSON.stringify(build) })
      },
    },
  ],
  define: { __RIFFMANCER_BUILD_ID__: JSON.stringify(build.buildId) },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8000',
      '/health': 'http://127.0.0.1:8000',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
})
