import { defineConfig } from '@playwright/test';
import { join } from 'node:path';

export default defineConfig({
  testDir: process.env.INTEGRATION_BASE_URL
    ? './tests/integration'
    : './tests/ui',
  outputDir: process.env.INTEGRATION_RESULTS_DIR
    ? join(process.env.INTEGRATION_RESULTS_DIR, 'playwright')
    : './artifacts/test-results',
  reporter: process.env.INTEGRATION_RESULTS_DIR
    ? [
        ['list'],
        [
          'junit',
          {
            outputFile: join(
              process.env.INTEGRATION_RESULTS_DIR,
              'results.xml',
            ),
          },
        ],
      ]
    : process.env.JS_CALC_ALLURE_RESULTS_DIR
      ? [
          ['list'],
          [
            'allure-playwright',
            { resultsDir: process.env.JS_CALC_ALLURE_RESULTS_DIR },
          ],
          [
            'json',
            {
              outputFile: join(
                process.env.JS_CALC_ALLURE_RESULTS_DIR,
                '..',
                'ui.json',
              ),
            },
          ],
          ...(process.env.GITHUB_ACTIONS === 'true' ? [['github']] : []),
        ]
      : [['list']],
  use: process.env.JS_CALC_ALLURE_RESULTS_DIR
    ? { screenshot: 'only-on-failure', trace: 'retain-on-failure' }
    : {},
  webServer: process.env.INTEGRATION_BASE_URL
    ? undefined
    : [
        {
          command: 'npm start',
          url: 'http://127.0.0.1:4174/openapi.json',
          env: {
            PORT: '4174',
            CORS_ALLOWED_ORIGINS: 'http://127.0.0.1:4176',
          },
        },
        {
          command:
            'npm run dev:ui -- --host 127.0.0.1 --port 4175 --strictPort',
          url: 'http://127.0.0.1:4175/',
          env: { API_PROXY_TARGET: 'http://127.0.0.1:4174' },
        },
        {
          command:
            'npm run build -- --outDir ../../artifacts/ui-test-build && npx vite preview src/ui --config vite.config.js --outDir ../../artifacts/ui-test-build --host 127.0.0.1 --port 4176 --strictPort',
          url: 'http://127.0.0.1:4176/js-calc/',
          env: {
            VITE_BASE_PATH: '/js-calc/',
            VITE_API_URL: 'http://127.0.0.1:4174',
          },
        },
      ],
});
