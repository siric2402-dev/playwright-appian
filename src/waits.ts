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
 * no busy indicator can be seen, and the network has quietened down.
 * Never waits for a fixed amount of time.
 *
 * "Seen" matters: Appian's loading bar fades out (opacity 0) instead of leaving
 * the page, and Playwright counts a faded element as visible. So this checks
 * what a person would actually see.
 */
export async function waitForAppian(page: Page, options: WaitOptions = {}): Promise<void> {
  const selectors = options.busySelectors ?? DEFAULT_BUSY_SELECTORS;
  const timeout = options.timeout ?? 15_000;

  await page.waitForLoadState('domcontentloaded', { timeout });

  // Appian keeps some connections open, so "network idle" may never come.
  // Give it a short chance, then rely on the busy indicators.
  await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => {});

  try {
    await page.waitForFunction(
      (sels: string[]) => {
        const canBeSeen = (el: Element) => {
          for (let e: Element | null = el; e; e = e.parentElement) {
            const style = getComputedStyle(e);
            if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
          }
          const box = el.getBoundingClientRect();
          return box.width > 0 && box.height > 0;
        };
        return !sels.some((s) => Array.from(document.querySelectorAll(s)).some(canBeSeen));
      },
      selectors,
      { timeout, polling: 100 },
    );
  } catch {
    const still = await page
      .evaluate((sels: string[]) => sels.filter((s) => document.querySelector(s)), selectors)
      .catch(() => selectors);
    throw new Error(
      `Appian still looked busy after ${timeout / 1000}s (still on screen: ${still.join(', ') || 'unknown'}). ` +
        'If this indicator never goes away on your version, pass your own busySelectors to appian(page, { busySelectors }).',
    );
  }
}
