import { expect, test } from '@playwright/test';
import { decide, openSample, signIn } from './helpers';

const REASON = 'The insured value is above my limit.';

test.beforeEach(({ page }) => signIn(page, 'Leon Fisk'));

test('shows the shape of the page while it loads, and says so when it is slow', async ({
  page,
}) => {
  await page.route('**/api/rules', () => undefined);
  await page.goto('/rules');
  await expect(page.locator('[aria-busy=true]')).toBeVisible();
  await expect(page.getByText('Your connection may be slow')).toBeVisible({ timeout: 8000 });
});

test('explains a page that cannot load, and recovers', async ({ page }) => {
  await page.route('**/api/rules', (route) => route.fulfill({ status: 502, body: '<html>' }));
  await page.goto('/rules');
  await expect(page.getByRole('alert')).toContainText('starting or busy', { timeout: 10_000 });
  await page.unroute('**/api/rules');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Rules', exact: true })).toBeVisible();
});

test('never sends an offline decision later, and keeps the reason', async ({ page, context }) => {
  await openSample(page, 'benning');
  let sent = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/decisions')) sent += 1;
  });
  await context.setOffline(true);
  await decide(page, 'Refer', REASON);
  await expect(page.getByText('You are offline, so nothing was sent.')).toBeVisible();

  const refreshed = page.waitForResponse('**/api/submissions/*');
  await context.setOffline(false);
  await refreshed;
  await expect(page.getByLabel('Reason')).toHaveValue(REASON);
  await expect(page.getByText('You are offline.')).toBeHidden();
  expect(sent).toBe(0);
});

test('shows what was saved when the answer to a decision is lost', async ({ page }) => {
  await openSample(page, 'benning');
  await page.route('**/decisions', async (route) => {
    await route.fetch();
    await route.abort();
  });
  await decide(page, 'Refer', REASON);
  await expect(page.getByText('In approval with the Senior underwriter')).toBeVisible();
});

test('keeps one broken page from taking the others down', async ({ page }) => {
  await page.route('**/api/rules', (route) =>
    route.fulfill({ json: { version: 1, rules: null, history: [] } }),
  );
  await page.goto('/rules');
  await expect(page.getByRole('button', { name: 'Reload the page' })).toBeVisible();
  await page.getByRole('link', { name: 'Records' }).click();
  await expect(page.getByText('entries are intact')).toBeVisible();
});

test('asks someone whose session has ended to sign in', async ({ page, context }) => {
  await expect(page.getByRole('link', { name: 'Queue' })).toBeVisible();
  await context.clearCookies();
  await expect(page.getByLabel('Password')).toBeVisible({ timeout: 10_000 });
});
