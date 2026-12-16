import { defineConfig } from '@playwright/test';
import { FAKE_URL } from './tests/fake-appian/serve';

// Tests for the library itself, against a fake Appian page. No Appian account needed:
//   npm test
export default defineConfig({
  testDir: './tests',
  reporter: 'list',
  use: {
    baseURL: FAKE_URL,
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  },
});
