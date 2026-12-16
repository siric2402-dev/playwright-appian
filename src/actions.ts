import { expect, type Locator, type Page } from '@playwright/test';
import { waitForAppian, type WaitOptions } from './waits';

export interface AppianOptions extends WaitOptions {
  /**
   * How long to keep looking for a field, button or option before failing, in ms.
   * Appian forms often load after a spinner, so a single look is not enough.
   * Default 10000.
   */
  findTimeout?: number;
}

const DEFAULT_FIND_TIMEOUT = 10_000;

/** Thrown when a label, button or option can't be found. Lists what is on screen instead. */
/**
 * Appian showed an error page (such as "403 Access Denied") instead of the site.
 * Thrown by goToSite so the test stops at once with the real reason.
 */
export class AppianErrorPage extends Error {
  constructor(site: string, heading: string, detail: string, url: string) {
    const hint = /denied|permission|403/i.test(heading + detail)
      ? '\nThe signed-in user is not allowed to see this site. Check you signed in with the right account, ' +
        'and that the site (and its sandbox or application) still exists and gives your account access.'
      : /not found|404/i.test(heading + detail)
        ? '\nCheck the site name: it is the part of the address after /suite/sites/.'
        : '';
    super(`Appian showed an error page instead of the site "${site}": ${heading}${detail ? ` (${detail})` : ''}\nAddress: ${url}${hint}`);
    this.name = 'AppianErrorPage';
  }
}

/** If Appian is showing one of its error pages, return its heading and message. */
async function readErrorPage(page: Page): Promise<{ heading: string; detail: string } | null> {
  return page
    .evaluate(() => {
      const title = document.title.trim();
      const heading = (document.querySelector('h1,h2,[role="heading"]')?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const looksLikeError =
        /^[45]\d\d\b/.test(title) || /^(access denied|page not found|site not found|something went wrong)/i.test(heading);
      if (!looksLikeError) return null;
      const body = (document.body?.innerText ?? '').replace(/\s+/g, ' ').trim();
      const detail = body.replace(heading, '').replace(/^[45]\d\d\s*/, '').trim().slice(0, 120);
      return { heading: heading || title, detail };
    })
    .catch(() => null);
}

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

/**
 * Keep looking (up to `timeout` ms) until one of the candidates is visible, then
 * return the first candidate, in order, that has a visible match. Null if none
 * appears in time. Candidates are tried in order, so put the strictest first.
 */
async function firstVisible(timeout: number, candidates: Locator[]): Promise<Locator | null> {
  const anyOf = candidates.map((c) => c.filter({ visible: true })).reduce((a, b) => a.or(b));
  try {
    await anyOf.first().waitFor({ state: 'visible', timeout });
  } catch {
    return null;
  }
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

/**
 * A short description of what Appian is showing, for error messages: open
 * dialogs, fields marked invalid, and validation or alert messages.
 */
async function describeScreen(page: Page): Promise<string> {
  const info = await page
    .evaluate(() => {
      const seen = (el: Element) => {
        const box = (el as HTMLElement).getBoundingClientRect();
        return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden';
      };
      const nameOf = (el: Element) => {
        const ids = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
        const byId = ids.map((id) => document.getElementById(id)?.textContent?.trim() ?? '').join(' ').trim();
        return el.getAttribute('aria-label') || byId || (el as HTMLInputElement).labels?.[0]?.textContent?.trim() || '';
      };
      const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      return {
        dialogs: Array.from(document.querySelectorAll('[role="dialog"]')).filter(seen).map((d) => nameOf(d) || text(d.querySelector('h1,h2,h3') ?? d).slice(0, 60)),
        invalid: Array.from(document.querySelectorAll('[aria-invalid="true"]')).filter(seen).map(nameOf).filter(Boolean),
        messages: Array.from(document.querySelectorAll('[role="alert"]')).filter(seen).map(text).filter(Boolean),
      };
    })
    .catch(() => ({ dialogs: [] as string[], invalid: [] as string[], messages: [] as string[] }));
  const lines: string[] = [];
  if (info.dialogs.length) lines.push(`Still open: ${info.dialogs.join(', ')}`);
  if (info.invalid.length) lines.push(`Fields marked invalid: ${[...new Set(info.invalid)].join(', ')}`);
  if (info.messages.length) lines.push(`Messages on screen: ${[...new Set(info.messages)].slice(0, 5).join(' | ')}`);
  return lines.length ? lines.join('\n') : 'No open form, invalid field or message was found on the screen.';
}

async function findField(page: Page, label: string, timeout: number): Promise<Locator> {
  // Only real input controls count, so a column header or button that happens
  // to be called "Title" is never mistaken for the Title field.
  const inputs = page.locator('input:not([type=hidden]), textarea, [role="textbox"], [role="spinbutton"]');
  const field = await firstVisible(timeout, [
    page.getByRole('textbox', { name: label, exact: true }),
    page.getByRole('spinbutton', { name: label, exact: true }),
    page.getByLabel(label, { exact: true }).and(inputs),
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
  const findTimeout = options.findTimeout ?? DEFAULT_FIND_TIMEOUT;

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
      const error = await readErrorPage(page);
      if (error) throw new AppianErrorPage(site, error.heading, error.detail, page.url());
      if (pageName) {
        const nav = await firstVisible(findTimeout, [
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
      const action = await firstVisible(findTimeout, [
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
      const field = await findField(page, label, findTimeout);
      await field.fill(value);
      // Appian validates and saves a field's value when it loses focus.
      await field.blur();
      await settle();
    },

    /** Open a dropdown by its label and pick an option by its text. */
    async selectDropdown(label: string, option: string) {
      const trigger = await firstVisible(findTimeout, [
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
        const appeared = await choice
          .first()
          .waitFor({ state: 'visible', timeout: findTimeout })
          .then(() => true, () => false);
        if (!appeared) {
          throw new AppianNotFoundError(`an option in "${label}" called`, option, await visibleNames(page, 'options'));
        }
        await choice.first().click();
      }
      await settle();
    },

    /** Click a button by its exact text, then wait for Appian to finish. */
    async clickButton(name: string) {
      const button = await firstVisible(findTimeout, [page.getByRole('button', { name, exact: true })]);
      if (!button) throw new AppianNotFoundError('a button called', name, await visibleNames(page, 'buttons'));
      await button.click();
      await settle();
    },

    /** Check that some text is visible on the page. */
    async expectText(text: string, opts: { timeout?: number } = {}) {
      // Same patience as finding a field: Appian lists can take a few seconds to refresh.
      try {
        await expect(page.getByText(text, { exact: false }).filter({ visible: true }).first()).toBeVisible({
          timeout: opts.timeout ?? findTimeout,
        });
      } catch (error) {
        throw new Error(`Expected to see "${text}" on the page, but it did not appear.\n${await describeScreen(page)}`, {
          cause: error,
        });
      }
    },
  };
}

export type Appian = ReturnType<typeof appian>;
