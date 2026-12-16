import { expect, type Locator, type Page } from '@playwright/test';
import { waitForAppian, type WaitOptions } from './waits';

export interface AppianOptions extends WaitOptions {}

/** Thrown when a label, button or option can't be found. Lists what is on screen instead. */
export class AppianNotFoundError extends Error {
  constructor(what: string, name: string, available: string[]) {
    const list = available.length ? available.map((a) => `  - ${a}`).join('\n') : '  (none found)';
    super(`Could not find ${what} "${name}".\nOn the screen right now:\n${list}`);
    this.name = 'AppianNotFoundError';
  }
}

/** Escape text for use in a regular expression. */
const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Matches a name exactly, or the name followed by more words. Appian adds an
 * action's description to its button name ("New request Action to create a…"),
 * but "New request" must still never match "New requestor".
 */
const startsWithName = (name: string) => new RegExp(`^\\s*${escapeRe(name)}(\\s|$)`, 'i');

/** Return the first locator that matches exactly one visible element, or null. */
async function firstVisible(candidates: Locator[]): Promise<Locator | null> {
  for (const candidate of candidates) {
    const visible = candidate.filter({ visible: true });
    if ((await visible.count()) > 0) return visible.first();
  }
  return null;
}

async function visibleNames(page: Page, kind: 'labels' | 'buttons' | 'options'): Promise<string[]> {
  if (kind === 'labels') {
    // Appian links labels to fields with aria-labelledby rather than <label for>,
    // so read each field's name the way a screen reader would.
    const names = await page
      .locator('input:not([type=hidden]), textarea, select, [role="combobox"], [role="textbox"], [role="spinbutton"]')
      .filter({ visible: true })
      .evaluateAll((els) =>
        els.map((el) => {
          const byId = (el.getAttribute('aria-labelledby') ?? '')
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent?.trim() ?? '')
            .join(' ')
            .trim();
          const labels = (el as HTMLInputElement).labels;
          const fromLabel = labels && labels.length ? (labels[0].textContent ?? '').trim() : '';
          return el.getAttribute('aria-label') || byId || fromLabel;
        }),
      );
    return [...new Set(names.filter(Boolean))].slice(0, 25);
  }
  const selector = {
    buttons: 'button, [role="button"], a[role="link"], a',
    options: '[role="option"], option',
  }[kind];
  const texts = await page
    .locator(selector)
    .filter({ visible: true })
    .evaluateAll((els) => els.map((e) => (e.textContent ?? '').trim()).filter(Boolean));
  return [...new Set(texts)].slice(0, 25);
}

async function findField(page: Page, label: string): Promise<Locator> {
  const field = await firstVisible([
    page.getByLabel(label, { exact: true }),
    page.getByRole('textbox', { name: label, exact: true }),
    page.getByRole('spinbutton', { name: label, exact: true }),
  ]);
  if (!field) throw new AppianNotFoundError('a field labelled', label, await visibleNames(page, 'labels'));
  return field;
}

/**
 * Wrap a Playwright page with Appian actions. Every action finds elements the way
 * a person reads the screen (by label, button text or page name) and waits for
 * Appian to finish before returning.
 */
export function appian(page: Page, options: AppianOptions = {}) {
  const settle = () => waitForAppian(page, options);

  return {
    page,

    /**
     * Open a site, and optionally one of its pages.
     * `site` is the site's URL stub (the part after /suite/sites/), e.g. "expenses".
     * `pageName` is the page's name as shown in the site's navigation, e.g. "Requests".
     */
    async goToSite(site: string, pageName?: string) {
      await page.goto(`/suite/sites/${encodeURIComponent(site)}`);
      await settle();
      if (pageName) {
        const nav = await firstVisible([
          page.getByRole('tab', { name: pageName, exact: true }),
          page.getByRole('link', { name: pageName, exact: true }),
          page.getByRole('button', { name: pageName, exact: true }),
        ]);
        if (!nav) throw new AppianNotFoundError('a site page called', pageName, await visibleNames(page, 'buttons'));
        await nav.click();
        await settle();
      }
    },

    /** Click a site action, related action or record action by its name. */
    async startAction(name: string) {
      const action = await firstVisible([
        page.getByRole('button', { name, exact: true }),
        page.getByRole('link', { name, exact: true }),
        page.getByRole('menuitem', { name, exact: true }),
        // Record list actions: Appian appends the action's description to the name.
        page.getByRole('button', { name: startsWithName(name) }),
        page.getByRole('link', { name: startsWithName(name) }),
      ]);
      if (!action) throw new AppianNotFoundError('an action called', name, await visibleNames(page, 'buttons'));
      await action.click();
      await settle();
    },

    /** Type into a text, number or paragraph field, found by its label. */
    async fillField(label: string, value: string) {
      const field = await findField(page, label);
      await field.fill(value);
      // Appian validates and saves a field's value when it loses focus.
      await field.blur();
      await settle();
    },

    /** Open a dropdown by its label and pick an option by its text. */
    async selectDropdown(label: string, option: string) {
      const trigger = await firstVisible([
        page.getByRole('combobox', { name: label, exact: true }),
        page.getByRole('button', { name: label, exact: true }),
        page.getByLabel(label, { exact: true }),
      ]);
      if (!trigger) throw new AppianNotFoundError('a dropdown labelled', label, await visibleNames(page, 'labels'));

      if ((await trigger.evaluate((el) => el.tagName)) === 'SELECT') {
        await trigger.selectOption({ label: option });
      } else {
        await trigger.click();
        const choice = page.getByRole('option', { name: option, exact: true }).filter({ visible: true });
        if ((await choice.count()) === 0) {
          throw new AppianNotFoundError(`an option in "${label}" called`, option, await visibleNames(page, 'options'));
        }
        await choice.first().click();
      }
      await settle();
    },

    /** Click a button by its exact text, then wait for Appian to finish. */
    async clickButton(name: string) {
      const button = await firstVisible([page.getByRole('button', { name, exact: true })]);
      if (!button) throw new AppianNotFoundError('a button called', name, await visibleNames(page, 'buttons'));
      await button.click();
      await settle();
    },

    /** Check that some text is visible on the page. */
    async expectText(text: string, opts: { timeout?: number } = {}) {
      await expect(page.getByText(text, { exact: false }).filter({ visible: true }).first()).toBeVisible(opts);
    },
  };
}

export type Appian = ReturnType<typeof appian>;
