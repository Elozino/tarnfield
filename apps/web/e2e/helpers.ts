import { expect, type Page } from '@playwright/test';
import { PASSWORD } from '../playwright.config';

/** Signs in through the page, as whoever is named. */
export async function signIn(page: Page, name: string) {
  await page.context().clearCookies();
  await page.goto('/');
  await page.getByRole('radio', { name }).check();
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
}

/** Sends in a sample and opens it once the agents have finished. Returns its address. */
export async function openSample(page: Page, sampleId: string) {
  const response = await page.request.post(`/api/samples/${sampleId}`);
  const { id } = await response.json();
  const address = `/submissions/${id}`;
  await page.goto(address);
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
  await expect(page.locator('main header').getByText('Being prepared')).toBeHidden({
    timeout: 15_000,
  });
  return address;
}

export async function decide(page: Page, action: string, reason: string) {
  await page.getByRole('radio', { name: action }).check();
  await page.getByLabel('Reason').fill(reason);
  await page.getByRole('button', { name: new RegExp(`^${action} `) }).click();
}
