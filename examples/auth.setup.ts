import { existsSync } from 'node:fs';
import { test as setup } from '@playwright/test';
import { isSignedIn, login, waitForManualLogin } from '../src';

const SESSION = '.auth/user.json';

// Runs before the other tests and makes sure there is a signed-in session.
// - If a saved session still works, it is reused (no sign-in at all).
// - If APPIAN_PASSWORD is set, it signs in with the username and password.
// - Otherwise a browser window opens and you sign in yourself, for example
//   with Appian ID's verification email. The session is then saved.
setup('sign in to Appian', async ({ browser, baseURL, page }) => {
  if (existsSync(SESSION)) {
    const saved = await browser.newContext({ storageState: SESSION, baseURL });
    const stillValid = await isSignedIn(await saved.newPage());
    await saved.close();
    if (stillValid) return;
  }

  if (process.env.APPIAN_PASSWORD) {
    await login(page, { username: process.env.APPIAN_USER ?? '', password: process.env.APPIAN_PASSWORD });
  } else {
    setup.setTimeout(6 * 60_000);
    await waitForManualLogin(page);
  }
  await page.context().storageState({ path: SESSION });
});
