import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

export const FAKE_URL = 'http://appian.test';
const html = (name: string) => readFileSync(join(__dirname, name), 'utf8');

/** Serve the fake Appian site for this page. No network or real Appian needed. */
export async function serveFakeAppian(page: Page) {
  await page.route(`${FAKE_URL}/**`, async (route) => {
    const url = new URL(route.request().url());
    const signedIn = ((await route.request().allHeaders())['cookie'] ?? '').includes('appian=1');
    if (url.pathname === '/suite/' || url.pathname === '/suite') {
      // Like Appian: show the sign-in page until you are signed in.
      if (signedIn) return route.fulfill({ contentType: 'text/html', body: html('site.html') });
      // Like Appian with an expired session: an Appian page loads first and only
      // then redirects to the sign-in page.
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Appian</title><p>Loading…</p><script>setTimeout(() => location.replace("/suite/portal/login.jsp"), 1200)</script>',
      });
    }
    if (url.pathname === '/suite/portal/login.jsp') {
      return route.fulfill({ contentType: 'text/html', body: html('login.html') });
    }
    if (url.pathname.startsWith('/suite/sites/expenses')) {
      return route.fulfill({ contentType: 'text/html', body: html('site.html') });
    }
    if (url.pathname.startsWith('/suite/sites/someone-elses')) {
      // What Appian shows for a site your account may not open.
      return route.fulfill({
        status: 403,
        contentType: 'text/html',
        body: '<!doctype html><title>403 Access Denied</title><div><p>403</p><h1>Access Denied</h1><p>You don\'t have permission to view this page</p></div>',
      });
    }
    return route.fulfill({ status: 404, body: 'Not found' });
  });
}
