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
});
