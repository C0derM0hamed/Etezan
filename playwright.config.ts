import { defineConfig } from '@playwright/test'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

function findChromiumExecutable(): string | undefined {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  }
  const cacheDir = join(homedir(), '.cache', 'ms-playwright')
  if (existsSync(cacheDir)) {
    const dirs = readdirSync(cacheDir)
      .filter((d) => d.startsWith('chromium_headless_shell-') || d.startsWith('chromium-'))
      .sort()
      .reverse()
    for (const dir of dirs) {
      const candidate = dir.startsWith('chromium_headless_shell-')
        ? join(cacheDir, dir, 'chrome-headless-shell-linux64', 'chrome-headless-shell')
        : join(cacheDir, dir, 'chrome-linux64', 'chrome')
      if (existsSync(candidate)) return candidate
    }
  }
  const fallback = join(homedir(), '.local', 'bin', 'chromium')
  return existsSync(fallback) ? fallback : undefined
}

const executablePath = findChromiumExecutable()

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  timeout: 60_000,
  retries: 0,
  use: {
    baseURL: 'http://localhost:8789',
    trace: 'on-first-retry',
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
})
