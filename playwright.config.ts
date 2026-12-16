import { defineConfig, devices } from '@playwright/test';
import 'dotenv/config';

// Tests against YOUR Appian environment. Put APPIAN_URL and APPIAN_SITE in a
// .env file (see .env.example), then:
//   npm run test:appian
// The first run opens a browser so you can sign in; later runs reuse the session.
export default defineConfig({
  testDir: './examples',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.APPIAN_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    // Signs in once and saves the session to .auth/user.json. Without a password
    // in .env, the browser is shown so you can sign in yourself.
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
      use: { headless: Boolean(process.env.APPIAN_PASSWORD) },
    },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], storageState: '.auth/user.json' },
      dependencies: ['setup'],
    },
  ],
});
