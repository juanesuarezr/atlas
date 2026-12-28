import { defineConfig, devices } from '@playwright/test'

const mac = process.platform === 'darwin'
export default defineConfig({
  testDir: 'tests/e2e', timeout: 120_000, expect: { timeout: 15_000 }, workers: 2, retries: 0, reporter: [['list'], ['json', { outputFile: 'test-results/e2e.json' }]],
  use: { baseURL: 'http://127.0.0.1:3100', locale: 'en-US', timezoneId: 'America/Bogota', trace: 'retain-on-failure', launchOptions: { args: mac ? ['--use-angle=metal', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } },
  projects: [
    { name: 'desktop', testIgnore: /small\.spec/, use: { ...devices['Desktop Chrome'], channel: 'chromium', viewport: { width: 1440, height: 900 } } },
    { name: 'phone', testMatch: /small\.spec/, use: { ...devices['Desktop Chrome'], channel: 'chromium', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: 'tablet', testMatch: /small\.spec/, use: { ...devices['Desktop Chrome'], channel: 'chromium', viewport: { width: 820, height: 1180 }, hasTouch: true } },
  ],
  // Empty keys win over .env: tests never spend the owner's quota
  webServer: { command: 'npm run build && node scripts/dev.ts --preview', env: { PORT: '3100', API_PORT: '8100', ATLAS_PUBLIC_URL: '', ATLAS_AI_DAILY: '', ATLAS_REAL_PRICES: '', DUFFEL_ACCESS_TOKEN: '', VIATOR_API_KEY: '', TICKETMASTER_API_KEY: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', GOOGLE_GENERATIVE_AI_API_KEY: '', ATLAS_AI_PROVIDER: '', ATLAS_ENV_FILE: '.cache/test.env' }, url: 'http://127.0.0.1:3100', timeout: 180_000, reuseExistingServer: !process.env.CI },
})
