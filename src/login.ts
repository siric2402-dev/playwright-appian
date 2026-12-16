import type { Page } from '@playwright/test';
import { waitForAppian } from './waits';

export interface AppianLogin {
  /** Username of a dedicated test user. Read it from an environment variable, never hard-code it. */
  username: string;
  password: string;
}

/**
 * Sign in to Appian. Call it once in a setup test and save the session with
 * `page.context().storageState({ path })`, so the other tests start signed in.
 * The page's baseURL must be your Appian address, e.g. https://you.appiancloud.com
 */
export async function login(page: Page, { username, password }: AppianLogin): Promise<void> {
  if (!username || !password) {
    throw new Error('login() needs a username and password. Set APPIAN_USER and APPIAN_PASSWORD in your .env file.');
  }
  await page.goto('/suite/');

  const user = page.getByLabel(/user ?name|email/i).or(page.locator('#un')).first();
  const pass = page.getByLabel(/password/i).or(page.locator('#pw')).first();
  await user.fill(username);
  await pass.fill(password);
  const loginUrl = page.url();
  await page.getByRole('button', { name: /^(sign in|log in)$/i }).click();

  // Signed in once the browser has left the login page.
  await page.waitForURL((url) => url.href !== loginUrl && !/\/(login|auth)/i.test(url.pathname), {
    timeout: 30_000,
  });
  await waitForAppian(page);
}
