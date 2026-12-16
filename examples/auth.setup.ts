import { test as setup } from '@playwright/test';
import { login } from '../src';

// Runs once before the other tests: signs in and saves the session,
// so every test starts already signed in.
setup('sign in to Appian', async ({ page }) => {
  await login(page, {
    username: process.env.APPIAN_USER ?? '',
    password: process.env.APPIAN_PASSWORD ?? '',
  });
  await page.context().storageState({ path: '.auth/user.json' });
});
