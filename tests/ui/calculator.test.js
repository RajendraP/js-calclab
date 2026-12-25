import { expect, test } from '@playwright/test';

const ui = 'http://127.0.0.1:4175/';

test('calculates using the development proxy and keyboard', async ({
  page,
}) => {
  await page.goto(ui);
  await page.getByLabel('First number').fill('0.1');
  await page.getByLabel('Second number').fill('0.2');
  await page.getByLabel('Second number').press('Enter');
  await expect(page.getByRole('status')).toHaveText(
    'Result: 0.30000000000000004',
  );

  await page.getByLabel('First number').fill('9');
  await page.getByLabel('Second number').fill('3');
  for (const [operation, result] of [
    ['subtract', '6'],
    ['multiply', '27'],
    ['divide', '3'],
  ]) {
    await page.getByLabel('Operation').selectOption(operation);
    await page.getByRole('button', { name: 'Calculate' }).click();
    await expect(page.getByRole('status')).toHaveText(`Result: ${result}`);
  }
});

test('shows validation and API errors without leaving a stale result', async ({
  page,
}) => {
  await page.goto(ui);
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Enter a finite number in both fields.',
  );

  await page.getByLabel('First number').fill('9');
  await page.getByLabel('Second number').fill('3');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByRole('status')).toHaveText('Result: 12');

  await page.getByLabel('Operation').selectOption('divide');
  await page.getByLabel('Second number').fill('0');
  await expect(page.getByRole('status')).toBeEmpty();
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByRole('status')).toHaveText('Cannot divide by zero');
});

test('reports network errors', async ({ page }) => {
  await page.route('**/api/calculate', (route) => route.abort());
  await page.goto(ui);
  await page.getByLabel('First number').fill('1');
  await page.getByLabel('Second number').fill('2');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Unable to complete the calculation. Check the API connection.',
  );
});

test('reports an invalid API response', async ({ page }) => {
  await page.route('**/api/calculate', (route) =>
    route.fulfill({ status: 502, body: 'Bad gateway' }),
  );
  await page.goto(ui);
  await page.getByLabel('First number').fill('1');
  await page.getByLabel('Second number').fill('2');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'The API returned an invalid response.',
  );
});

test('ignores a pending calculation when input changes', async ({ page }) => {
  await page.addInitScript(() => {
    globalThis.fetch = () =>
      new Promise((resolve) => {
        globalThis.completeCalculation = () =>
          resolve(new Response(JSON.stringify({ result: 3 })));
      });
  });
  await page.goto(ui);
  await page.getByLabel('First number').fill('1');
  await page.getByLabel('Second number').fill('2');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByRole('status')).toHaveText('Calculating...');
  await page.getByLabel('Second number').fill('4');
  await page.evaluate(async () => {
    globalThis.completeCalculation();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await expect(page.getByRole('status')).toBeEmpty();
});

test('production build works under a Pages path with a cross-origin API', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:4176/js-calc/');
  await expect(page.locator('script[type="module"]')).toHaveAttribute(
    'src',
    /^\/js-calc\/assets\//,
  );
  await page.getByLabel('First number').fill('7');
  await page.getByLabel('Second number').fill('8');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByRole('status')).toHaveText('Result: 15');
});
