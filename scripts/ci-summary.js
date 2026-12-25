import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

/** @typedef {{status: string, errors?: {message?: string}[]}} UiResult */
/** @typedef {{status: string, results?: UiResult[]}} UiTest */
/** @typedef {{title: string, tests?: UiTest[]}} UiSpec */
/** @typedef {{specs?: UiSpec[], suites?: UiSuite[]}} UiSuite */

/**
 * @param {string} text
 */
function escapeText(text) {
  return stripVTControlCharacters(text)
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 300)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\`*_{}[\]()#+.!|])/g, '\\$1');
}

/**
 * @param {string} directory
 * @param {string} name
 */
function readReport(directory, name) {
  if (!directory) return null;
  const path = join(directory, `${name}.json`);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`Could not read test report ${path}`, { cause: error });
  }
}

/**
 * @param {string} directory
 * @param {Record<string, string | undefined>} environment
 */
export function createSummary(directory, environment) {
  const lines = [
    '## CI results',
    '',
    '| Step | Result |',
    '| --- | --- |',
    ...[
      ['Quality checks', environment.QUALITY],
      ['Browser installation', environment.BROWSER],
      ['Unit, API, and UI tests', environment.TESTS],
      ['Coverage', environment.COVERAGE],
      ['UI build', environment.BUILD],
    ].map(([label, status]) => `| ${label} | ${status || 'not run'} |`),
    '',
    '### Test results',
    '',
    '| Suite | Passed | Failed | Skipped | Flaky |',
    '| --- | ---: | ---: | ---: | ---: |',
  ];
  /** @type {string[]} */
  const failures = [];

  for (const [name, label] of [
    ['unit', 'Unit'],
    ['api', 'API'],
    ['ui', 'UI'],
  ]) {
    const report = readReport(directory, name);
    if (!report) {
      lines.push(
        `| ${label} | unavailable | unavailable | unavailable | unavailable |`,
      );
      continue;
    }

    if (name === 'ui') {
      const { expected, unexpected, skipped, flaky } = report.stats || {};
      if (![expected, unexpected, skipped, flaky].every(Number.isInteger)) {
        throw new Error(`Invalid UI test report in ${directory}`);
      }
      lines.push(
        `| ${label} | ${expected} | ${unexpected} | ${skipped} | ${flaky} |`,
      );
      /** @param {UiSuite[]} suites */
      function collectUiFailures(suites) {
        for (const suite of suites) {
          for (const spec of suite.specs || []) {
            for (const test of spec.tests || []) {
              if (test.status !== 'unexpected') continue;
              const result = test.results?.at(-1);
              failures.push(
                `- **UI:** ${escapeText(String(spec.title))} — ${escapeText(String(result?.errors?.[0]?.message || result?.status || 'failed'))}`,
              );
            }
          }
          collectUiFailures(suite.suites || []);
        }
      }
      collectUiFailures(report.suites || []);
      for (const error of report.errors || []) {
        failures.push(
          `- **UI:** ${escapeText(String(error.message || 'Test runner error'))}`,
        );
      }
    } else {
      const { numPassedTests, numFailedTests, numPendingTests } = report;
      if (
        ![numPassedTests, numFailedTests, numPendingTests].every(
          Number.isInteger,
        )
      ) {
        throw new Error(`Invalid ${label} test report in ${directory}`);
      }
      lines.push(
        `| ${label} | ${numPassedTests} | ${numFailedTests} | ${numPendingTests} | 0 |`,
      );
      for (const file of report.testResults || []) {
        for (const test of file.assertionResults || []) {
          if (test.status !== 'failed') continue;
          failures.push(
            `- **${label}:** ${escapeText(String(test.fullName || test.title))} — ${escapeText(String(test.failureMessages?.[0] || 'failed'))}`,
          );
        }
        if (file.status === 'failed' && !file.assertionResults?.length) {
          failures.push(
            `- **${label}:** ${escapeText(String(file.message || file.name || 'Test runner error'))}`,
          );
        }
      }
    }
  }

  if (failures.length) {
    lines.push('', '### Failures', '', ...failures.slice(0, 10));
    if (failures.length > 10) {
      lines.push(
        '',
        `${failures.length - 10} more failures; see the workflow logs.`,
      );
    }
  }
  lines.push(
    '',
    environment.ARTIFACT_URL
      ? `[Download test results and the Allure report](${environment.ARTIFACT_URL})`
      : 'No test artifact was uploaded.',
  );
  return `${lines.join('\n')}\n`;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const summary = createSummary(process.env.TEST_REPORT_DIR || '', process.env);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  } else {
    process.stdout.write(summary);
  }
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `summary=${Buffer.from(summary).toString('base64')}\n`,
    );
  }
}
