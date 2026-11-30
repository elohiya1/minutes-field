import { defineConfig, devices } from '@playwright/test'

const PORT = 3105

export default defineConfig({
  testDir: 'e2e',
  // The tests share one database, so they run one at a time.
  workers: 1,
  timeout: 45_000,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, screenshot: 'only-on-failure' },
  webServer: {
    command: 'npm run build && tsx e2e/server.ts',
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 90_000,
  },
  projects: [
    // Safari's engine at an iPad's landscape size.
    { name: 'ipad-safari', use: { ...devices['iPad (gen 7) landscape'] } },
    // Chromium can synthesise real touch gestures, which WebKit automation cannot.
    {
      name: 'touch',
      grep: /@touch/,
      use: {
        ...devices['iPad (gen 7) landscape'],
        defaultBrowserType: 'chromium',
        channel: process.env.CHROME_CHANNEL,
      },
    },
  ],
})
