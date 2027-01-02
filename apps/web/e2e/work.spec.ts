import { expect, test } from '@playwright/test';
import { PASSWORD } from '../playwright.config';
import { decide, openSample, signIn } from './helpers';

test('an underwriter refers a file up, and a senior underwriter approves it', async ({ page }) => {
  await signIn(page, 'Leon Fisk');
  const file = await openSample(page, 'benning');

  await page.getByRole('radio', { name: 'Quote' }).check();
  await expect(page.getByRole('alert')).toContainText('needs the Senior underwriter');
  await expect(page.getByRole('button', { name: 'Quote Benning Hotels' })).toBeDisabled();
  await page.getByRole('radio', { name: 'Decline' }).check();
  await expect(page.getByRole('button', { name: 'Decline Benning Hotels' })).toBeDisabled();
  await decide(page, 'Refer', 'The insured value is above my limit.');
  await expect(page.getByText('In approval with the Senior underwriter')).toBeVisible();

  await signIn(page, 'Victor Osei');
  await page.goto(file);
  await page.getByRole('radio', { name: 'Quote' }).check();
  await page.getByLabel('Annual premium').fill('$118,000');
  await page.getByText('Read the email this sends').click();
  await expect(page.getByText('Tarnfield would like to offer terms')).toBeVisible();
  await decide(page, 'Quote', 'Well protected buildings and a steady operator.');
  await expect(page.getByRole('heading', { name: 'Quoted at $118,000 a year' })).toBeVisible();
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
  await expect(page.getByText('It goes only if you send it.')).toBeVisible();
  await page.getByRole('button', { name: 'Approve and send' }).click();
  await page.getByRole('button', { name: 'Use the sample reply' }).click();
  await expect(page.getByText('Ready to decide')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('This file is with the underwriters.')).toBeVisible();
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
  await expect(page.getByText('This file is with the underwriters.')).toBeVisible();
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

test('someone sends in an email of their own, with a PDF and a spreadsheet', async ({ page }) => {
  const sample = new URL('../../api/samples/orrin/', import.meta.url).pathname;
  await signIn(page, 'Ama Boateng');
  await page.goto('/inbox');
  await page.getByLabel('Broker’s firm').fill('My own brokerage');
  await page.getByLabel('Broker’s email address').fill('me@broker.example');
  await page.getByLabel('Subject').fill('A cold store');
  await page.getByLabel('Email', { exact: true }).fill('Please quote from March 15, 2027.');
  await page
    .getByLabel('Files')
    .setInputFiles(
      ['Application form.pdf', 'Locations and values.xlsx', 'Claims history.pdf'].map(
        (name) => sample + name,
      ),
    );
  await page.locator('form').getByRole('button', { name: 'Send in' }).click();
  await expect(page.getByText('Ready to decide')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Locations and values' }).click();
  await expect(page.getByLabel('Locations and values.xlsx')).toContainText('Des Moines | 410');
});

test('the queue can show the soonest start date first', async ({ page }) => {
  await signIn(page, 'Leon Fisk');
  await openSample(page, 'summit');
  await openSample(page, 'orrin');
  await page.goto('/');
  await page.getByRole('radio', { name: 'Cover starts soonest' }).check();
  const waiting = page.locator('section').filter({ hasText: 'For the Underwriter' });
  const starts = await waiting.getByText(/^Starts /).allTextContents();
  const days = starts.map((text) => Date.parse(`${text.replace('Starts ', '')} 2027`));
  expect(days.length).toBeGreaterThan(1);
  expect(days).toEqual(days.toSorted((one, other) => one - other));
});

test('warns about files that have waited too long', async ({ page }) => {
  await signIn(page, 'Leon Fisk');
  await openSample(page, 'orrin');
  await page.route('**/api/submissions', async (route) => {
    const response = await route.fetch();
    const queue = await response.json();
    const items = queue.items.map((item: object, i: number) => ({ ...item, isLate: i === 0 }));
    await route.fulfill({ json: { ...queue, items } });
  });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('1 file has waited more than 2 working days');
  await expect(page.getByRole('listitem').getByText('Waiting too long')).toHaveCount(1);
});

test('an underwriter can decline a small file the guide says no to', async ({ page }) => {
  await signIn(page, 'Leon Fisk');
  await openSample(page, 'brightwick');
  await decide(page, 'Decline', 'Fireworks are on the list we decline.');
  await expect(page.getByRole('heading', { name: 'Declined' })).toBeVisible();
});

test('leads from a file to the guide it was checked against', async ({ page }) => {
  await signIn(page, 'Leon Fisk');
  await openSample(page, 'kessler');
  await page.goto('/files');
  const row = page.getByRole('link', { name: /Kessler/ }).first();
  await expect(row).toContainText('With the Senior underwriter');
  await row.click();
  await page.getByRole('link', { name: 'See the guide' }).click();
  await expect(page.getByRole('heading', { name: 'Appetite guide' })).toBeVisible();
  await expect(page.getByText('A building is more than 50 years old.')).toBeVisible();
  const oldAndSmall = page.getByRole('row', { name: 'Has any reason to refer' });
  await expect(oldAndSmall.getByRole('cell')).toHaveText([
    'Must refer',
    'Quote or decline',
    'Quote or decline',
  ]);
});

test('tells people when a file was blocked, and drafts the email that sends it back', async ({
  page,
}) => {
  await signIn(page, 'Ama Boateng');
  await openSample(page, 'harlow');
  await expect(page.getByText('We blocked Claims history.pdf. It contains a script')).toBeVisible();
  await expect(page.getByLabel('Message')).toHaveValue(/A clean copy of Claims history\.pdf/);
  await expect(page.getByRole('button', { name: 'Approve and send' })).toBeEnabled();
});

test('someone checks a scan, and only then is the file ready', async ({ page }) => {
  await signIn(page, 'Ama Boateng');
  await openSample(page, 'bramley');
  await expect(page.getByText('Nobody has checked it yet')).toBeHidden();
  await page.getByRole('button', { name: 'Application form' }).click();
  await expect(page.getByText('Nobody has checked it yet')).toBeVisible();
  const words = page.getByLabel('Words in the scan');
  await expect(words).toHaveValue(/Annual revenue: \$4,800,000/);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Open the scan' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('Application form.pdf');
  await words.fill((await words.inputValue()).replace('$4,800,000', '$4,900,000'));
  await page.getByRole('button', { name: 'These words match the scan' }).click();
  await expect(page.getByText('Ready to decide')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Checked against it by Ama Boateng')).toBeVisible();
  await expect(page.getByText('$4,900,000', { exact: true })).toBeVisible();
});

test('finds what was done on a broker’s files', async ({ page }) => {
  await signIn(page, 'Leon Fisk');
  await openSample(page, 'kessler');
  await openSample(page, 'lakefront');
  await page.goto('/records');
  const searches: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/records?q=')) searches.push(request.url());
  });
  await page
    .getByPlaceholder('Search by business, broker, reference or person')
    .pressSequentially('orchard', { delay: 40 });
  await expect(page.getByRole('link', { name: /Lakefront/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Kessler/ }).first()).toBeVisible();
  // One search for the whole word, not one for each letter.
  expect(searches.filter((url) => !url.endsWith('q='))).toHaveLength(1);
});

test('only the chief can change the rules', async ({ page }) => {
  const save = page.getByRole('button', { name: 'Change the guide' });
  await signIn(page, 'Imran Qureshi');
  await page.goto('/rules');
  await expect(page.getByText('Only the Chief Underwriting Officer can change it')).toBeVisible();
  await expect(save).toBeHidden();
  await signIn(page, 'Helen Marsh');
  await page.goto('/rules');
  await save.click();
  await page.getByLabel('Buildings older than, in years').fill('60');
  await page.getByLabel('Why you are changing it').fill('Newer wiring rules in most states.');
  await page.getByRole('button', { name: 'Save as a new version' }).click();
  await expect(page.getByText('A building is more than 60 years old.')).toBeVisible();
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
  for (const path of ['/', '/files', '/inbox', '/records', '/rules', '/checklist', file]) {
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForLoadState('networkidle').catch(() => undefined);
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(extra, path).toBeLessThanOrEqual(0);
  }
});

test('each role finds its own work in the queue, and everyone’s under All files', async ({
  page,
}) => {
  await signIn(page, 'Leon Fisk');
  for (const sample of ['larkspur', 'hartwell', 'sable', 'northgate'])
    await openSample(page, sample);
  const own = [
    ['Ama Boateng', 'Larkspur Business Center'],
    ['Leon Fisk', 'Hartwell Bicycles'],
    ['Victor Osei', 'Sable Point Inn'],
    ['Helen Marsh', 'Northgate Appliance Distribution'],
  ] as const;
  const companies = own.map(([, company]) => company);
  for (const [name, company] of own) {
    await signIn(page, name);
    await expect(page.getByRole('link', { name: company }).first()).toBeVisible();
    for (const other of companies.filter((each) => each !== company))
      await expect(page.getByRole('link', { name: other })).toHaveCount(0);
    await page.getByRole('link', { name: 'All files', exact: true }).click();
    for (const each of companies)
      await expect(page.getByRole('link', { name: each }).first()).toBeVisible();
  }
  // Helen looks for what the senior underwriter still has to do, opens it and comes back.
  await page.getByRole('button', { name: /^Senior underwriter/ }).click();
  await expect(page.getByRole('link', { name: 'Northgate' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Sable Point Inn' }).first().click();
  await expect(page.getByRole('heading', { name: 'Your decision' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: /^Senior underwriter/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await signIn(page, 'Imran Qureshi');
  await expect(page.getByText('so nothing waits here')).toBeVisible();
});

test('Records shows what was done, and All files where each file is', async ({ page }) => {
  const reason = 'Chemicals are on the list we decline.';
  await signIn(page, 'Leon Fisk');
  await openSample(page, 'thornbury');
  await decide(page, 'Decline', reason);
  await expect(page.getByRole('heading', { name: 'Declined' })).toBeVisible();
  for (const name of ['Leon Fisk', 'Victor Osei', 'Helen Marsh', 'Imran Qureshi']) {
    await signIn(page, name);
    await page.getByRole('link', { name: 'Records' }).click();
    await expect(page.getByText('entries are intact')).toBeVisible();
    const declined = page.getByRole('listitem').filter({ hasText: reason }).first();
    await expect(declined).toContainText('Declined');
    await expect(declined).toContainText('Leon Fisk');
    await expect(declined.getByRole('link', { name: 'Thornbury Adhesives' })).toBeVisible();
    await page.getByRole('link', { name: 'All files', exact: true }).click();
    await expect(page.getByRole('link', { name: /Thornbury/ }).first()).toBeVisible();
    await expect(page.getByText(reason)).toHaveCount(0);
  }
  await page.getByRole('link', { name: 'Records' }).click();
  await page.getByRole('link', { name: 'Thornbury Adhesives' }).first().click();
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
});

test('the team’s agreement with the agents is on All files, not on a queue', async ({ page }) => {
  await signIn(page, 'Leon Fisk');
  await openSample(page, 'thornbury');
  await decide(page, 'Decline', 'Chemicals are on the list we decline.');
  await expect(page.getByRole('heading', { name: 'Declined' })).toBeVisible();
  const line = page.getByText(/^Across the team, .+ the AI agents recommended\.$/);
  const people: [string, number][] = [
    ['Ama Boateng', 0],
    ['Leon Fisk', 0],
    ['Victor Osei', 1],
    ['Helen Marsh', 1],
    ['Imran Qureshi', 1],
  ];
  for (const [name, lines] of people) {
    await signIn(page, name);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/waiting for you|Queue/);
    await expect(page.getByText(/^\d+ closed$/)).toHaveCount(lines);
    await expect(page.getByText(/recommendations|agents recommended/)).toHaveCount(0);
    await page.getByRole('link', { name: 'All files', exact: true }).click();
    await expect(page.getByRole('button', { name: /^Everyone/ })).toBeVisible();
    await expect(line).toHaveCount(lines);
  }
});
