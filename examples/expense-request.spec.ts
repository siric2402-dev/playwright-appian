import { test } from '@playwright/test';
import { appian } from '../src'; // in your own project: from 'playwright-appian'

// Runs against the sample Expenses app described in the README.
test('a new expense request appears in the list', async ({ page }) => {
  const title = `Team lunch ${Date.now()}`; // unique, so reruns don't match old rows

  const ap = appian(page);
  await ap.goToSite('expenses', 'Requests');
  await ap.startAction('New request');
  await ap.fillField('Title', title);
  await ap.fillField('Amount', '84.50');
  await ap.selectDropdown('Category', 'Meals');
  await ap.clickButton('Submit');
  await ap.expectText(title);
});
