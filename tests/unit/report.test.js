import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createSummary } from '../../scripts/ci-summary.js';
import { createPerformanceSummary } from '../../scripts/performance-summary.js';

const script = resolve('scripts/test-report.js');

describe('combined test report', () => {
  let directory;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'js-calc-report-'));
    mkdirSync(join(directory, 'bin'));
    const npm = join(directory, 'bin', 'npm');
    writeFileSync(
      npm,
      `#!/bin/sh
printf '%s\\n' "$*" >> "$REPORT_LOG"
if [ -n "\${GITHUB_OUTPUT:-}" ]; then printf 'report_dir=unexpected\\n' >> "$GITHUB_OUTPUT"; fi
case "$*" in
  *"run test:unit"*) [ "\${FAIL_UNIT:-}" != yes ] || exit 7 ;;
  *"exec -- allure awesome"*)
    [ "\${FAIL_REPORT:-}" != yes ] || exit 8
    while [ "$#" -gt 0 ]; do
      if [ "$1" = --output ]; then
        shift
        mkdir -p "$1"
        printf 'report' > "$1/index.html"
        break
      fi
      shift
    done
    ;;
esac
`,
    );
    chmodSync(npm, 0o755);
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  function run(extraEnv = {}) {
    return spawnSync(process.execPath, [script], {
      cwd: directory,
      encoding: 'utf8',
      env: {
        ...process.env,
        FAIL_UNIT: '',
        FAIL_REPORT: '',
        GITHUB_OUTPUT: '',
        ...extraEnv,
        REPORT_LOG: join(directory, 'calls.log'),
        PATH: `${join(directory, 'bin')}:${process.env.PATH}`,
      },
    });
  }

  it('creates a separate report from all three suites on each run', () => {
    expect(run().status).toBe(0);
    expect(run().status).toBe(0);
    const runs = readdirSync(join(directory, 'artifacts', 'allure-runs'));
    expect(runs).toHaveLength(2);
    for (const name of runs) {
      expect(
        existsSync(
          join(
            directory,
            'artifacts',
            'allure-runs',
            name,
            'report',
            'index.html',
          ),
        ),
      ).toBe(true);
    }
    expect(readFileSync(join(directory, 'calls.log'), 'utf8')).toMatch(
      /run test:unit[\s\S]*run test:api[\s\S]*run test:ui[\s\S]*exec -- allure awesome/,
    );
  });

  it('generates a report but fails when a suite fails', () => {
    const result = run({ FAIL_UNIT: 'yes' });
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain('Allure report:');
    expect(readFileSync(join(directory, 'calls.log'), 'utf8')).toMatch(
      /run test:unit[\s\S]*run test:api[\s\S]*run test:ui[\s\S]*exec -- allure awesome/,
    );
  });

  it('fails when report generation fails', () => {
    const result = run({ FAIL_REPORT: 'yes' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Allure did not generate');
  });

  it('exposes the actual report directory without passing the output file to suites', () => {
    const output = join(directory, 'github-output');
    expect(run({ GITHUB_OUTPUT: output }).status).toBe(0);
    const entry = readFileSync(output, 'utf8').trim();
    expect(entry).toMatch(/^report_dir=artifacts\/allure-runs\/run-/);
    expect(existsSync(join(directory, entry.slice('report_dir='.length)))).toBe(
      true,
    );
    expect(entry).not.toContain('unexpected');
  });
});

describe('CI test summary', () => {
  let directory;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'js-calc-summary-'));
  });

  describe('CI performance summary', () => {
    let directory;

    beforeEach(() => {
      directory = mkdtempSync(join(tmpdir(), 'js-calc-perf-summary-'));
    });

    afterEach(() => {
      rmSync(directory, { recursive: true, force: true });
    });

    it('reports the measured percentiles and failures even when k6 fails', () => {
      writeFileSync(
        join(directory, 'summary.json'),
        JSON.stringify({
          metrics: {
            http_req_duration: {
              'p(90)': 12,
              'p(95)': 30,
              'p(99)': 250,
              thresholds: {
                'p(90)<75': false,
                'p(95)<100': false,
                'p(99)<200': true,
              },
            },
            http_req_failed: { value: 0.01 },
            http_reqs: { count: 100 },
          },
        }),
      );
      const summary = createPerformanceSummary(directory, {
        PERFORMANCE: 'failure',
        ARTIFACT_URL: 'https://example.test/performance',
      });
      expect(summary).toContain('Result: **failure**');
      expect(summary).toContain('| p90 latency | 12.00 ms | < 75 ms |');
      expect(summary).toContain('| p95 latency | 30.00 ms | < 100 ms |');
      expect(summary).toContain('| p99 latency | 250.00 ms | < 200 ms |');
      expect(summary).toContain('| HTTP failure rate | 1.00% | 0% |');
      expect(summary).toContain('https://example.test/performance');
    });

    it('reports missing results on failure but rejects missing or invalid successful results', () => {
      expect(
        createPerformanceSummary(directory, { PERFORMANCE: 'failure' }),
      ).toContain('No k6 summary is available');
      expect(() =>
        createPerformanceSummary(directory, { PERFORMANCE: 'success' }),
      ).toThrow('without a k6 summary');
      writeFileSync(join(directory, 'summary.json'), '{}');
      expect(() =>
        createPerformanceSummary(directory, { PERFORMANCE: 'success' }),
      ).toThrow('Invalid k6 performance summary');
    });
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it('reports per-suite results and safe failure details, including unavailable suites', () => {
    writeFileSync(
      join(directory, 'unit.json'),
      JSON.stringify({
        numPassedTests: 2,
        numFailedTests: 1,
        numPendingTests: 1,
        testResults: [
          {
            assertionResults: [
              {
                status: 'failed',
                fullName: 'unit | failure',
                failureMessages: ['<bad>'],
              },
            ],
          },
        ],
      }),
    );
    writeFileSync(
      join(directory, 'ui.json'),
      JSON.stringify({
        stats: { expected: 4, unexpected: 1, skipped: 0, flaky: 1 },
        suites: [
          {
            suites: [
              {
                specs: [
                  {
                    title: 'UI failure',
                    tests: [
                      {
                        status: 'unexpected',
                        results: [
                          { status: 'failed', errors: [{ message: 'oops' }] },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    );

    const summary = createSummary(directory, {
      TESTS: 'failure',
      ARTIFACT_URL: 'https://example.test/artifact',
    });

    expect(summary).toContain('| Unit | 2 | 1 | 1 | 0 |');
    expect(summary).toContain('| API | unavailable | unavailable');
    expect(summary).toContain('| UI | 4 | 1 | 0 | 1 |');
    expect(summary).toContain('unit \\| failure');
    expect(summary).toContain('&lt;bad&gt;');
    expect(summary).toContain('UI failure');
    expect(summary).toContain('https://example.test/artifact');
  });

  it('reports a malformed result instead of treating it as success', () => {
    writeFileSync(join(directory, 'unit.json'), '{"numPassedTests":0}');

    expect(() => createSummary(directory, {})).toThrow(
      'Invalid Unit test report',
    );
  });
});
