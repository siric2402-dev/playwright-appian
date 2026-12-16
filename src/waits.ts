import type { Page } from '@playwright/test';

/**
 * Selectors that mean "Appian is still working". Checked on Appian 26.9:
 * while a form saves or a dialog loads, Appian shows a loading bar at the top
 * of the page (LoadingBar---loading_bar). aria-busy is kept for other versions.
 * Add your own with `appian(page, { busySelectors: [...] })` if yours differs.
 */
export const DEFAULT_BUSY_SELECTORS = ['[class*="LoadingBar---loading_bar"]', '[aria-busy="true"]'];

export interface WaitOptions {
  busySelectors?: string[];
  /** Longest time to wait for Appian to finish, in ms. Default 15000. */
  timeout?: number;
}

/**
 * Wait until Appian has finished what it was doing after an action:
 * no busy indicators on screen, and the network has quietened down.
 * Never waits for a fixed amount of time.
 */
export async function waitForAppian(page: Page, options: WaitOptions = {}): Promise<void> {
  const selectors = options.busySelectors ?? DEFAULT_BUSY_SELECTORS;
  const timeout = options.timeout ?? 15_000;

  await page.waitForLoadState('domcontentloaded', { timeout });

  // Appian keeps some connections open, so "network idle" may never come.
  // Give it a short chance, then rely on the busy indicators.
  await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => {});

  for (const selector of selectors) {
    await page
      .locator(selector)
      .first()
      .waitFor({ state: 'hidden', timeout })
      .catch(() => {
        throw new Error(
          `Appian still looked busy after ${timeout / 1000}s (an element matching ${selector} stayed on screen).`,
        );
      });
  }
}
