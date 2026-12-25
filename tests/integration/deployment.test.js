import { expect, test } from '@playwright/test';

const baseUrl = process.env.INTEGRATION_BASE_URL;
if (!baseUrl) throw new Error('INTEGRATION_BASE_URL is required');

test('packaged API handles valid and invalid calculations', async ({
  request,
}) => {
  const valid = await request.post(`${baseUrl}/api/calculate`, {
    data: { operation: 'add', left: 2, right: 3 },
  });
  expect(valid.status()).toBe(200);
  expect(await valid.json()).toEqual({ result: 5 });

  const invalid = await request.post(`${baseUrl}/api/calculate`, {
    data: { operation: 'divide', left: 2, right: 0 },
  });
  expect(invalid.status()).toBe(400);
  expect(await invalid.json()).toEqual({ error: 'Cannot divide by zero' });
});

test('built UI uses the packaged API', async ({ page }) => {
  await page.goto(baseUrl);
  await page.getByLabel('First number').fill('7');
  await page.getByLabel('Second number').fill('8');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByRole('status')).toHaveText('Result: 15');
  await page.getByLabel('Operation').selectOption('divide');
  await page.getByLabel('Second number').fill('0');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByRole('status')).toHaveText('Cannot divide by zero');
});
