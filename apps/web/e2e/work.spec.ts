import { expect, test } from '@playwright/test';
import { PASSWORD } from '../playwright.config';
import { decide, openSample, signIn } from './helpers';

test('an underwriter refers a file up, and the manager approves it', async ({ page }) => {
  await signIn(page, 'Leon Fisk');
  const file = await openSample(page, 'benning');

  await page.getByRole('radio', { name: 'Quote' }).check();
  await expect(page.getByRole('alert')).toContainText('needs the Underwriting manager');
  await expect(page.getByRole('button', { name: 'Quote Benning Hotels' })).toBeDisabled();
  await decide(page, 'Refer', 'The premium is above my limit.');
  await expect(page.getByText('In approval with the Underwriting manager')).toBeVisible();

  await signIn(page, 'Victor Osei');
  await page.goto(file);
  await decide(page, 'Quote', 'Well protected buildings and a steady operator.');
  await expect(page.getByRole('heading', { name: 'Quoted at $175,800 a year' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'In the policy system' })).toBeVisible();
});

test('a reason leads to the words in the broker’s document', async ({ page }) => {
  await signIn(page, 'Leon Fisk');
  await openSample(page, 'kessler');
  await page.getByRole('button', { name: 'Show source' }).first().click();
  await expect(page.locator('mark')).toBeInViewport();
});

test('a reply from the broker finishes a file that was waiting', async ({ page }) => {
  await signIn(page, 'Ama Boateng');
  await openSample(page, 'delmar');
  await expect(page.getByRole('heading', { name: 'Still missing' })).toBeVisible();
  await page.getByRole('button', { name: 'Use the sample reply' }).click();
  await expect(page.getByText('Ready to decide')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('This file is with the Underwriter.')).toBeVisible();
});

test('shows which agent is working on a file', async ({ page }) => {
  await signIn(page, 'Leon Fisk');
  const file = await openSample(page, 'orrin');
  await page.route('**/api/submissions/*', async (route) => {
    const response = await route.fetch();
    const submission = await response.json();
    await route.fulfill({ json: { ...submission, status: 'preparing', step: 'check' } });
  });
  await page.goto(file);
  await expect(page.locator('[aria-current=step]')).toHaveText('Checking agent looks for problems');
  await expect(page.getByRole('listitem').filter({ hasText: 'Reading agent' })).toContainText(
    'done',
  );
});

test('opens a file at its top, even from the bottom of a long list', async ({ page }) => {
  await signIn(page, 'Leon Fisk');
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.goto('/inbox');
  const lastSample = page.getByRole('listitem').getByRole('button', { name: 'Send in' }).last();
  await lastSample.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, 400));
  await lastSample.click();
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('shows which address an email to the broker goes to', async ({ page }) => {
  const address = 'submissions@halden.example';
  await signIn(page, 'Leon Fisk');
  await openSample(page, 'orrin');
  await expect(page.locator('main header')).toContainText(address);
  await page.getByRole('button', { name: 'Write to the broker' }).click();
  await expect(page.getByRole('definition').filter({ hasText: address })).toBeVisible();
  await page.getByLabel('Message').fill('What is the core of the steel panels made of?');
  await page.getByRole('button', { name: 'Send email' }).click();
  await expect(page.getByText(`Leon Fisk to ${address}`)).toBeVisible();
});

test('an assistant works on a file without seeing the recommendation', async ({ page }) => {
  await signIn(page, 'Ama Boateng');
  await expect(page.getByRole('link', { name: 'Records' })).toBeHidden();
  await openSample(page, 'orrin');
  await expect(page.getByText('This file is with the Underwriter.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Correct a value' })).toBeVisible();
  await expect(page.getByText('The agents recommend')).toBeHidden();
  await page.goto('/records');
  await expect(page.getByText('Your role cannot open this page')).toBeVisible();
});

test('signs in with a username and password typed by hand', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Username').fill('helen@tarnfield.example');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Chief Underwriting Officer')).toBeVisible();
});

test('only the chief can change the rules', async ({ page }) => {
  const save = page.getByRole('button', { name: 'Save rules' });
  await signIn(page, 'Imran Qureshi');
  await page.goto('/rules');
  await expect(page.getByText('Only the Chief Underwriting Officer can change them')).toBeVisible();
  await expect(save).toBeHidden();
  await signIn(page, 'Helen Marsh');
  await page.goto('/rules');
  await expect(save).toBeVisible();
});

test('the checklist leads back to where its reader came from', async ({ page }) => {
  await page.goto('/checklist');
  await expect(page.getByRole('link', { name: 'Back to sign in' })).toBeVisible();
  await signIn(page, 'Leon Fisk');
  await page.goto('/checklist');
  await page.getByRole('link', { name: 'Back to the inbox' }).click();
  await expect(page.getByRole('heading', { name: 'Inbox' })).toBeVisible();
  await signIn(page, 'Imran Qureshi');
  await page.goto('/checklist');
  await expect(page.getByRole('link', { name: 'Back to the queue' })).toBeVisible();
});

test('every page fits a phone', async ({ page }) => {
  await signIn(page, 'Leon Fisk');
  const file = await openSample(page, 'tolland');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/', '/inbox', '/records', '/rules', '/checklist', file]) {
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForLoadState('networkidle').catch(() => undefined);
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(extra, path).toBeLessThanOrEqual(0);
  }
});
