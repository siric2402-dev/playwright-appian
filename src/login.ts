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

/**
 * Appian's "User options" menu (your initials, top right). It is only there when
 * you are signed in, so it is a reliable sign. The address alone is not:
 * Appian first loads its own page and only then redirects to the sign-in page.
 */
const userMenu = (page: Page) => page.getByRole('button', { name: /user options/i }).filter({ visible: true });

/**
 * Decide whether the page is signed in, looking for up to `timeout` ms:
 * true as soon as the user menu appears; false as soon as a sign-in page shows
 * (another website, or a password field), or if neither appears in time.
 */
async function checkSignedIn(page: Page, appOrigin: string, timeout: number): Promise<boolean> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if ((await userMenu(page).count()) > 0) return true;
    const url = new URL(page.url());
    const onSignInPage =
      url.origin !== appOrigin ||
      /\/(login|auth)/i.test(url.pathname) ||
      (await page.locator('input[type="password"]').filter({ visible: true }).count()) > 0;
    // Give Appian a moment to redirect before trusting a sign-in page.
    if (onSignInPage && Date.now() > deadline - timeout + 2_000) return false;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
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
  if (await checkSignedIn(page, appOrigin, 15_000)) return; // already signed in

  console.log(`\nSign in to Appian in the browser window (you have ${Math.round(timeout / 60_000)} minutes).`);
  console.log('Complete every step, including any verification email. The test continues on its own.\n');
  await userMenu(page).first().waitFor({ state: 'visible', timeout });
  await waitForAppian(page);
}

/**
 * True if this page's session is still signed in to Appian: after opening
 * /suite/, Appian's user menu appears instead of a sign-in page.
 */
export async function isSignedIn(page: Page): Promise<boolean> {
  const response = await page.goto('/suite/');
  const appOrigin = new URL(response?.request().url() ?? page.url()).origin;
  return checkSignedIn(page, appOrigin, 15_000);
}
