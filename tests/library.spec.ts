import { test, expect } from '@playwright/test';
import { appian, login, waitForManualLogin, isSignedIn, AppianNotFoundError, AppianErrorPage } from '../src';
import { serveFakeAppian } from './fake-appian/serve';

test.beforeEach(async ({ page }) => {
  await serveFakeAppian(page);
});

test('the Episode 1 test passes against the fake Appian site', async ({ page }) => {
  const ap = appian(page);
  await ap.goToSite('expenses', 'Requests');
  await ap.startAction('New request');
  await ap.fillField('Title', 'Team lunch');
  await ap.fillField('Amount', '84.50');
  await ap.selectDropdown('Category', 'Meals');
  await ap.clickButton('Submit');
  await ap.expectText('Team lunch');
  await expect(page.getByRole('row').last()).toContainText('Meals');
});

test('clickButton waits for Appian to finish instead of a fixed time', async ({ page }) => {
  const ap = appian(page);
  await ap.goToSite('expenses');
  await ap.startAction('New request');
  await ap.fillField('Title', 'Hotel');
  await ap.clickButton('Submit');
  // The fake site takes 800 ms to save; right after clickButton the form must already be closed,
  // without any fixed wait in the test.
  await expect(page.getByRole('heading', { name: 'New request' })).toBeHidden({ timeout: 100 });
  // The list refreshes 1.5 s later; expectText waits for it.
  await appian(page).expectText('Hotel');
});

test('a faded-out loading bar left in the page does not block the next action', async ({ page }) => {
  const ap = appian(page);
  await ap.goToSite('expenses');
  await ap.startAction('New request');
  await ap.fillField('Title', 'First');
  await ap.clickButton('Submit');
  // The bar is still in the page (opacity 0). The next actions must not wait for it.
  await expect(page.locator('.LoadingBar---loading_bar')).toHaveCount(1);
  const started = Date.now();
  await ap.startAction('New request');
  expect(Date.now() - started).toBeLessThan(5_000);
});

test('exact names: "Submit" never clicks "Submit later"', async ({ page }) => {
  const ap = appian(page);
  await ap.goToSite('expenses');
  await ap.startAction('New request');
  await ap.clickButton('Submit');
  expect(await page.title()).not.toBe('WRONG BUTTON');
});

test('startAction finds an action whose name includes its description, but not a longer name', async ({ page }) => {
  const ap = appian(page);
  await ap.goToSite('expenses');
  await ap.startAction('New request');
  await expect(page.getByRole('heading', { name: 'New request' })).toBeVisible();
  expect(await page.title()).not.toBe('WRONG BUTTON'); // "New requestor" was not clicked
});

test('goToSite switches to the named page', async ({ page }) => {
  const ap = appian(page);
  await ap.goToSite('expenses', 'Reports');
  await expect(page.getByRole('heading', { name: 'Reports' })).toBeVisible();
});

test('a missing label gives one clear error listing what is on screen', async ({ page }) => {
  const ap = appian(page, { findTimeout: 2_000 });
  await ap.goToSite('expenses');
  await ap.startAction('New request');
  const error = await ap.fillField('Titel', 'typo').catch((e) => e);
  expect(error).toBeInstanceOf(AppianNotFoundError);
  expect(error.message).toContain('Could not find a field labelled "Titel"');
  expect(error.message).toContain('- Title');
  expect(error.message).toContain('- Amount');
  expect(error.message).toContain('- Category');
});

test('a missing dropdown option lists the options that exist', async ({ page }) => {
  const ap = appian(page, { findTimeout: 2_000 });
  await ap.goToSite('expenses');
  await ap.startAction('New request');
  const error = await ap.selectDropdown('Category', 'Fuel').catch((e) => e);
  expect(error.message).toContain('"Fuel"');
  expect(error.message).toContain('- Meals');
  expect(error.message).toContain('- Supplies');
});

test('login signs in and lands on the site', async ({ page }) => {
  await login(page, { username: 'tester', password: 'secret' });
  await expect(page).toHaveURL(/\/suite\/sites\/expenses/);
  await appian(page).expectText('Taxi to airport');
});

test('login without credentials explains what to set', async ({ page }) => {
  const error = await login(page, { username: '', password: '' }).catch((e) => e);
  expect(error.message).toContain('APPIAN_USER');
});

test('waitForManualLogin waits while a person signs in, then continues', async ({ page }) => {
  const done = waitForManualLogin(page, { timeout: 15_000 });
  // Play the person: fill in the sign-in form shown in the browser.
  await page.getByLabel('Username').fill('tester');
  await page.getByLabel('Password').fill('secret');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await done;
  await expect(page).toHaveURL(/\/suite\/sites\/expenses/);
});

test('isSignedIn is false on the sign-in page and true after signing in', async ({ page }) => {
  expect(await isSignedIn(page)).toBe(false);
  await login(page, { username: 'tester', password: 'secret' });
  expect(await isSignedIn(page)).toBe(true);
});

test('when Submit does not save, the error says which field Appian rejected', async ({ page }) => {
  const ap = appian(page, { findTimeout: 2_000 });
  await ap.goToSite('expenses');
  await ap.startAction('New request');
  await ap.fillField('Amount', '10'); // Title left empty on purpose
  await ap.clickButton('Submit');
  const error = await ap.expectText('Never saved').catch((e) => e);
  expect(error.message).toContain('Expected to see "Never saved"');
  expect(error.message).toContain('Still open: New request');
  expect(error.message).toContain('Fields marked invalid: Title');
  expect(error.message).toContain('A value is required');
});

test('isSignedIn is not fooled by an Appian page that redirects to sign-in a moment later', async ({ page }) => {
  // No session: /suite/ first shows an Appian page, then redirects to the sign-in page after 1.2 s.
  const started = Date.now();
  expect(await isSignedIn(page)).toBe(false);
  expect(Date.now() - started).toBeLessThan(10_000);
});

test('goToSite stops at once with Appian\'s reason when it shows Access Denied', async ({ page }) => {
  const ap = appian(page);
  const started = Date.now();
  const error = await ap.goToSite('someone-elses').catch((e) => e);
  expect(error).toBeInstanceOf(AppianErrorPage);
  expect(error.message).toContain('Access Denied');
  expect(error.message).toContain("You don't have permission to view this page");
  expect(error.message).toContain('not allowed to see this site');
  expect(Date.now() - started).toBeLessThan(5_000);
});
