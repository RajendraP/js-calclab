import { expect, test } from './fixtures.js';

test.describe('standard calculator tests', () => {
  test.beforeEach(async ({ calculator }) => {
    await calculator.goto();
  });

  test('calculates using the development proxy and keyboard', async ({
    calculator,
  }) => {
    await calculator.enterNumbers('0.1', '0.2');
    await calculator.calculateWithEnter();
    await expect(calculator.status).toHaveText('Result: 0.30000000000000004');

    await calculator.enterNumbers('9', '3');
    for (const [operation, result] of [
      ['subtract', '6'],
      ['multiply', '27'],
      ['divide', '3'],
    ]) {
      await calculator.selectOperation(operation);
      await calculator.calculate();
      await expect(calculator.status).toHaveText(`Result: ${result}`);
    }
  });

  test('shows validation and API errors without leaving a stale result', async ({
    calculator,
  }) => {
    await calculator.calculate();
    await expect(calculator.status).toHaveText(
      'Enter a finite number in both fields.',
    );

    await calculator.enterNumbers('9', '3');
    await calculator.calculate();
    await expect(calculator.status).toHaveText('Result: 12');

    await calculator.selectOperation('divide');
    await calculator.secondNumber.fill('0');
    await expect(calculator.status).toBeEmpty();
    await calculator.calculate();
    await expect(calculator.status).toHaveText('Cannot divide by zero');
  });
});

test('reports network errors', async ({ page, calculator }) => {
  await page.route('**/api/calculate', (route) => route.abort());
  await calculator.goto();
  await calculator.enterNumbers('1', '2');
  await calculator.calculate();
  await expect(calculator.status).toHaveText(
    'Unable to complete the calculation. Check the API connection.',
  );
});

test('reports an invalid API response', async ({ page, calculator }) => {
  await page.route('**/api/calculate', (route) =>
    route.fulfill({ status: 502, body: 'Bad gateway' }),
  );
  await calculator.goto();
  await calculator.enterNumbers('1', '2');
  await calculator.calculate();
  await expect(calculator.status).toHaveText(
    'The API returned an invalid response.',
  );
});

test('ignores a pending calculation when input changes', async ({
  page,
  calculator,
}) => {
  await page.addInitScript(() => {
    globalThis.fetch = () =>
      new Promise((resolve) => {
        globalThis.completeCalculation = () =>
          resolve(new Response(JSON.stringify({ result: 3 })));
      });
  });
  await calculator.goto();
  await calculator.enterNumbers('1', '2');
  await calculator.calculate();
  await expect(calculator.status).toHaveText('Calculating...');
  await calculator.secondNumber.fill('4');
  await page.evaluate(async () => {
    globalThis.completeCalculation();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await expect(calculator.status).toBeEmpty();
});

test('production build works under a Pages path with a cross-origin API', async ({
  page,
  calculator,
}) => {
  await calculator.goto('http://127.0.0.1:4176/js-calc/');
  await expect(page.locator('script[type="module"]')).toHaveAttribute(
    'src',
    /^\/js-calc\/assets\//,
  );
  await calculator.enterNumbers('7', '8');
  await calculator.calculate();
  await expect(calculator.status).toHaveText('Result: 15');
});
