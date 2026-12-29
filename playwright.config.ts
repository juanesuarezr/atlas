import { defineConfig, devices } from '@playwright/test'

const mac = process.platform === 'darwin'
// GitHub's machines draw the globe without a graphics card: everything works, several times slower
const slow = process.env.CI ? 4 : 1
export default defineConfig({
  testDir: 'tests/e2e', timeout: 120_000 * slow, expect: { timeout: 15_000 * slow }, workers: 2, retries: 0, reporter: [['list'], ['json', { outputFile: 'test-results/e2e.json' }]],
  use: { baseURL: 'http://127.0.0.1:3100', locale: 'en-US', timezoneId: 'America/Bogota', trace: 'retain-on-failure', launchOptions: { args: mac ? ['--use-angle=metal', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } },
  projects: [
    { name: 'desktop', testIgnore: /small\.spec/, use: { ...devices['Desktop Chrome'], channel: 'chromium', viewport: { width: 1440, height: 900 } } },
    { name: 'firefox', testMatch: /(journey|market|resilience)\.spec/, use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 }, launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true } } } },
    { name: 'phone', testMatch: /small\.spec/, use: { ...devices['Desktop Chrome'], channel: 'chromium', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    // What every browser on an iPhone uses, in the space its bars leave free. Playwright's WebKit loses mouse clicks on this macOS, so only the test that taps runs here
    { name: 'iphone', testMatch: /small\.spec/, grep: /one thing/, use: { ...devices['iPhone 15'], viewport: { width: 393, height: 675 }, locale: 'en-US', launchOptions: {} } },
    { name: 'tablet', testMatch: /small\.spec/, use: { ...devices['Desktop Chrome'], channel: 'chromium', viewport: { width: 820, height: 1180 }, hasTouch: true } },
  ],
  // Empty keys win over .env: tests never spend the owner's quota
  webServer: { command: 'npm run build && node scripts/dev.ts --preview', env: { PORT: '3100', API_PORT: '8100', ATLAS_PUBLIC_URL: '', ATLAS_AI_DAILY: '', ATLAS_REAL_PRICES: '', DUFFEL_ACCESS_TOKEN: '', VIATOR_API_KEY: '', TICKETMASTER_API_KEY: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', GOOGLE_GENERATIVE_AI_API_KEY: '', ATLAS_AI_PROVIDER: '', ATLAS_ENV_FILE: '.cache/test.env' }, url: 'http://127.0.0.1:3100', timeout: 180_000, reuseExistingServer: !process.env.CI },
})
