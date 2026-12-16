import { defineConfig, devices } from '@playwright/test';
import 'dotenv/config';

// Tests against YOUR Appian environment. Put APPIAN_URL, APPIAN_USER and
// APPIAN_PASSWORD in a .env file (see .env.example), then:
//   npm run test:appian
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
    // Signs in once and saves the session to .auth/user.json.
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], storageState: '.auth/user.json' },
      dependencies: ['setup'],
    },
  ],
});
