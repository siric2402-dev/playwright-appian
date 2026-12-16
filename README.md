# playwright-appian

Readable [Playwright](https://playwright.dev) tests for Appian apps. Find fields by their label, wait for Appian instead of a timer, and never write an XPath.

```ts
const ap = appian(page);
await ap.goToSite('expenses', 'Requests');
await ap.startAction('New request');
await ap.fillField('Title', 'Team lunch');
await ap.fillField('Amount', '84.50');
await ap.selectDropdown('Category', 'Meals');
await ap.clickButton('Submit');
await ap.expectText('Team lunch');
```

The same test in raw Playwright needs to know how each SAIL component is built (which role a dropdown has, which element holds its options, when Appian has finished saving). This library handles that for you, so tests read like the test case.

> Not affiliated with or endorsed by Appian Corporation. "Appian" is a trademark of Appian Corporation. This library contains no Appian code; it drives a web browser the way a person would.

## Install

```bash
npm init playwright@latest        # if you don't have a Playwright project yet
npm install -D playwright-appian
```

## Actions (v0.1)

| Action | What it does | Example |
| --- | --- | --- |
| `login(page, { username, password })` | Signs in. Use it once in a setup test and save the session | see `examples/auth.setup.ts` |
| `goToSite(site, page?)` | Opens a site by its URL stub, then one of its pages by name | `ap.goToSite('expenses', 'Requests')` |
| `startAction(name)` | Clicks a site, record or related action by name | `ap.startAction('New request')` |
| `fillField(label, value)` | Types into a text, number or paragraph field by its label | `ap.fillField('Title', 'Team lunch')` |
| `selectDropdown(label, option)` | Opens a dropdown by its label and picks an option | `ap.selectDropdown('Category', 'Meals')` |
| `clickButton(name)` | Clicks a button by its exact text and waits for Appian | `ap.clickButton('Submit')` |
| `expectText(text)` | Checks that text is visible on the page | `ap.expectText('Team lunch')` |

How it behaves:

- **Finds things the way a user does:** by accessible label, role and visible text. It never uses Appian's generated IDs or CSS classes, which change between releases.
- **Exact names:** `clickButton('Submit')` will never click "Submit later".
- **Waits for Appian, not for time:** after each action it waits until no busy indicator is on screen. There is no `waitForTimeout` anywhere.
- **One clear error:** if a label isn't found, the error lists the labels that are on the screen:

  ```
  Could not find a field labelled "Titel".
  On the screen right now:
    - Title
    - Amount
    - Category
  ```

If your Appian version shows its busy state differently, add your own indicator:

```ts
const ap = appian(page, { busySelectors: ['[aria-busy="true"]', '.my-loading-spinner'] });
```

## Run the example against your Appian site

1. Build the sample app below in your own environment (a free [Appian Community Edition](https://community.appian.com/p/community-edition) works).
2. Create a separate Appian user for tests.
3. Copy `.env.example` to `.env` and fill in `APPIAN_URL`, `APPIAN_USER` and `APPIAN_PASSWORD`. `.env` is git-ignored; never put passwords in code.
4. Run:

   ```bash
   npm install
   npx playwright install chromium
   npm run test:appian
   ```

   The `setup` project signs in once and saves the session to `.auth/user.json`; the tests reuse it. Open the HTML report with `npx playwright show-report`.

### Sample app

- Record type **Expense Request** with fields Title (text), Amount (number), Category (text) and Status (text)
- Action **New request**: a form with Title, Amount, a Category dropdown (Meals, Travel, Supplies) and a Submit button
- Site **Expenses** (URL stub `expenses`) with a page **Requests** that lists the records

## How Appian renders (notes for contributors)

Checked with `npx playwright codegen` against Appian version: _to be filled in_.

| Component | How Playwright sees it |
| --- | --- |
| Text and number fields | _to be filled in_ |
| Dropdown and its options | _to be filled in_ |
| Buttons | _to be filled in_ |
| Site pages (tabs or links) | _to be filled in_ |
| Busy indicator | _to be filled in_ |

## Developing the library

The library's own tests run against a small fake Appian page in `tests/fake-appian/`, so they need no Appian account:

```bash
npm install
npx playwright install chromium
npm test          # 8 tests against the fake page
npm run typecheck
npm run build     # compiles to dist/
```

## Licence

MIT
