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
| `login(page, { username, password })` | Signs in on a plain username/password page. Use it once in a setup test and save the session | see `examples/auth.setup.ts` |
| `waitForManualLogin(page)` | Opens the sign-in page and waits while **you** sign in (Appian ID, verification email, single sign-on) | see `examples/auth.setup.ts` |
| `isSignedIn(page)` | Checks whether a saved session still works | see `examples/auth.setup.ts` |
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

- **Patient, not slow:** each action keeps looking for its field, button or option for up to 10 seconds, because Appian forms often appear after a loading spinner. It moves on the moment the element appears. Change the limit with `appian(page, { findTimeout: 20_000 })`.

If your Appian version shows its busy state differently, add your own indicator:

```ts
const ap = appian(page, { busySelectors: ['[aria-busy="true"]', '.my-loading-spinner'] });
```

## Run the example against your Appian site

1. Build the sample app below in your own environment (a free [Appian Community Edition](https://community.appian.com/p/community-edition) works).
2. Copy `.env.example` to `.env` and set `APPIAN_URL` and `APPIAN_SITE` (your site's web address identifier). `.env` is git-ignored.
3. Run:

   ```bash
   npm install
   npx playwright install chromium
   npm run test:appian
   ```

**Signing in.** The `setup` project makes sure there is a signed-in session in `.auth/user.json` (git-ignored) before the tests run:

- If the saved session still works, it is reused and nothing opens.
- If `.env` has `APPIAN_USER` and `APPIAN_PASSWORD`, it signs in with them. Use a separate test user, and only on sites with a plain username/password page.
- Otherwise a browser window opens and you sign in yourself, including any verification email (Appian ID on Community Edition works this way). The session is then saved, and later runs skip this step until Appian's session expires.

To force a fresh sign-in, delete the `.auth` folder. Open the HTML report with `npx playwright show-report`.

### Sample app

- Record type **Expense Request** with fields Title (text), Amount (number), Category (text) and Status (text)
- Action **New request**: a form with Title, Amount, a Category dropdown (Meals, Travel, Supplies) and a Submit button
- Site **Expenses** with a Record List page **Requests** for that record type. The record list shows the **New request** button.

On a shared Community Edition environment, site addresses must be unique, so use something like `yourprefix-expenses` and set `APPIAN_SITE` to match.

Quickest way to build it (about 20 minutes): create the record type with **New Data Model** and the four fields, use **Actions > Generate Record Actions > Create** for the form and process, rename the action to "New request", turn the Category text field into a dropdown, and add the site with one **Record List** page.

## How Appian renders (notes for contributors)

Checked against Appian 26.9 (Community Edition, December 2026) with the sample app.

| Component | How Playwright sees it |
| --- | --- |
| Text and decimal fields | `textbox` named by its label ("Title", "Amount"), so `getByLabel` works |
| Dropdown | a `div` with role `combobox`, labelled through `aria-labelledby` ("Category") |
| Dropdown options | `li` elements with role `option` and the option text; the placeholder is an option too |
| Form buttons | plain `<button>` with its text ("Submit", "Cancel") |
| Record list actions | `button` whose name is the action name **plus its description**, e.g. "New request Action to create a new Expense Request". `startAction` matches the start of the name |
| Action forms | open in a `dialog` named after the action |
| Site pages | with a single page, Appian hides the page name in the header, so call `goToSite(site)` without a page |
| Busy indicator | no `aria-busy`; a loading bar `div.LoadingBar---loading_bar` appears at the top while Appian works |
| After submit | the dialog closes and the list refreshes on `/suite/sites/<site>/page/<page>/view/all` |

## Developing the library

The library's own tests run against a small fake Appian page in `tests/fake-appian/`, so they need no Appian account:

```bash
npm install
npx playwright install chromium
npm test          # 12 tests against the fake page
npm run typecheck
npm run build     # compiles to dist/
```

## Licence

MIT
