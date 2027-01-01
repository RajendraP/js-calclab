import { test as base, expect } from '@playwright/test';
import { CalculatorPage } from './pages/calculator.page.js';

export const test = base.extend({
  calculator: async ({ page }, use) => {
    await use(new CalculatorPage(page));
  },
});

export { expect };
