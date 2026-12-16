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

/** True if the page is on the Appian site itself and shows no sign-in form. */
async function onAppianSignedIn(page: Page, appOrigin: string): Promise<boolean> {
  const url = new URL(page.url());
  if (url.origin !== appOrigin || /\/(login|auth)/i.test(url.pathname)) return false;
  const passwordField = page.locator('input[type="password"]').filter({ visible: true });
  return (await passwordField.count()) === 0;
}

/**
 * Open the Appian sign-in page and wait for a person to sign in by hand.
 * Use this when sign-in needs a human step, such as Appian ID's verification
 * email or single sign-on. Run it with a visible browser (headed), then save the
 * session with `page.context().storageState({ path })`.
 */
export async function waitForManualLogin(page: Page, options: { timeout?: number } = {}): Promise<void> {
  const timeout = options.timeout ?? 5 * 60_000;
  const response = await page.goto('/suite/');
  const appOrigin = new URL(response?.request().url() ?? page.url()).origin;
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
  if (await onAppianSignedIn(page, appOrigin)) return; // already signed in

  console.log(`\nSign in to Appian in the browser window (you have ${Math.round(timeout / 60_000)} minutes).`);
  console.log('Complete every step, including any verification email. The test continues on its own.\n');
  const signInUrl = page.url();
  await page.waitForURL(
    (url) =>
      url.href !== signInUrl && url.origin === appOrigin && url.pathname.startsWith('/suite') && !/\/(login|auth)/i.test(url.pathname),
    { timeout },
  );
  await waitForAppian(page);
}

/**
 * True if this page's session is still signed in to Appian: opening /suite/
 * stays on the Appian site and shows no sign-in form.
 */
export async function isSignedIn(page: Page): Promise<boolean> {
  const response = await page.goto('/suite/');
  const appOrigin = new URL(response?.request().url() ?? page.url()).origin;
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
  return onAppianSignedIn(page, appOrigin);
}
