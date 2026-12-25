import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

describe('development lifecycle', () => {
  let directory;
  let log;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'js-calc-lifecycle-'));
    log = join(directory, 'docker.log');
    copyFileSync('dev.sh', join(directory, 'dev.sh'));
    mkdirSync(join(directory, 'bin'));
    const docker = join(directory, 'bin', 'docker');
    writeFileSync(
      docker,
      `#!/bin/sh
printf '%s\\n' "$*" >> "$DOCKER_LOG"
case "$*" in *"sonar-scanner"*) printf 'scanner output\\n'; printf 'scanner diagnostic\\n' >&2 ;; esac
if [ -n "\${EXPECT_SONAR_TOKEN:-}" ] && [ "$2" = "--profile" ] && [ "\${SONAR_TOKEN:-}" != "$EXPECT_SONAR_TOKEN" ]; then exit 8; fi
if [ "\${FAIL_DOCKER_ACTION:-}" = "$2" ]; then exit 7; fi
if [ -n "\${FAIL_DOCKER_MATCH:-}" ]; then
  case "$*" in *"$FAIL_DOCKER_MATCH"*) exit 7 ;; esac
fi
case "$*" in *"run -d --rm --no-deps --name"*) printf 'test-api-id\\n' ;; esac
if [ "$2" = "ps" ] && [ "\${MOCK_RUNNING:-}" = "yes" ]; then printf 'already-running\\n'; fi
`,
    );
    chmodSync(docker, 0o755);
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  function run(args, extraEnv = {}) {
    return spawnSync('sh', [join(directory, 'dev.sh'), ...args], {
      encoding: 'utf8',
      env: {
        ...process.env,
        FAIL_DOCKER_ACTION: '',
        FAIL_DOCKER_MATCH: '',
        MOCK_RUNNING: '',
        SONAR_TOKEN: '',
        EXPECT_SONAR_TOKEN: '',
        HOME: directory,
        ...extraEnv,
        DOCKER_LOG: log,
        PATH: `${join(directory, 'bin')}:${process.env.PATH}`,
      },
    });
  }

  function calls() {
    return existsSync(log) ? readFileSync(log, 'utf8') : '';
  }

  it('runs prerequisites once before the selected test suite', () => {
    const result = run(['test', 'api']);

    expect(result.status).toBe(0);
    const commands = calls();
    expect(commands.match(/compose config --quiet/g)).toHaveLength(1);
    expect(commands.match(/compose build dev/g)).toHaveLength(1);
    expect(commands).toMatch(/npm run check[\s\S]*npm run test:api/);
  });

  it('stops when a prerequisite fails', () => {
    const result = run(['test', 'api'], { FAIL_DOCKER_ACTION: 'build' });

    expect(result.status).toBe(7);
    expect(calls()).not.toContain('npm run test:api');
  });

  it('runs coverage after the standard prerequisites', () => {
    expect(run(['test', 'coverage']).status).toBe(0);
    expect(calls()).toMatch(/npm run check[\s\S]*npm run test:coverage/);
  });

  it('runs the combined test report after the standard prerequisites', () => {
    expect(run(['test', 'report']).status).toBe(0);
    expect(calls()).toMatch(/npm run check[\s\S]*npm run test:report/);
  });

  it('updates schemas after both core suites pass, without running UI tests', () => {
    const result = run(['test', 'core']);

    expect(result.status).toBe(0);
    expect(calls()).toMatch(
      /npm run test:unit[\s\S]*npm run openapi:generate && npm run test:api[\s\S]*-v .*\/schema:\/workspace\/schema.*npm run openapi:generate/,
    );
    expect(calls()).not.toContain('npm run test:ui');
  });

  it.each(['npm run test:unit', 'npm run test:api'])(
    'does not update schemas if %s fails',
    (failedCommand) => {
      const result = run(['test', 'core'], {
        FAIL_DOCKER_MATCH: failedCommand,
      });

      expect(result.status).toBe(7);
      expect(calls()).not.toContain(' -v ');
    },
  );

  it('runs UI tests after updating schemas in the full lifecycle', () => {
    expect(run(['test']).status).toBe(0);
    expect(calls()).toMatch(
      /-v .*\/schema:\/workspace\/schema.*npm run openapi:generate[\s\S]*npm run test:ui/,
    );
  });

  it('fails explicitly for unconfigured publishing', () => {
    const push = run(['push']);

    expect(push.status).not.toBe(0);
    expect(push.stderr).toContain('nothing was pushed');
    expect(calls()).toBe('');
  });

  it('runs performance checks and cleans up only its temporary API', () => {
    const result = run(['test', 'perf']);

    expect(result.status).toBe(0);
    expect(calls()).toMatch(
      /npm run check[\s\S]*build perf-api[\s\S]*up -d prometheus grafana[\s\S]*run -d --rm --no-deps --name[\s\S]*probe\.js[\s\S]*experimental-prometheus-rw[\s\S]*PERF_PROBE=metrics[\s\S]*stop test-api-id/,
    );
    expect(calls()).not.toContain('stop prometheus grafana');
  });

  it('stops its temporary API if the performance test fails', () => {
    const result = run(['test', 'perf'], {
      FAIL_DOCKER_MATCH: 'experimental-prometheus-rw',
    });

    expect(result.status).toBe(7);
    expect(calls()).toContain('stop test-api-id');
    expect(calls()).not.toContain('PERF_PROBE=metrics');
  });

  it('stops only performance monitoring when requested', () => {
    expect(run(['perf', 'stop']).status).toBe(0);
    expect(calls()).toMatch(
      /-p js-calc-perf-\d+ --profile perf stop prometheus grafana/,
    );
  });

  it('starts and stops the isolated API monitoring stack', () => {
    expect(run(['observe', 'start']).status).toBe(0);
    expect(run(['observe', 'api', 'stop']).status).toBe(0);
    expect(run(['observe', 'api', 'start']).status).toBe(0);
    expect(run(['observe', 'logs']).status).toBe(0);
    expect(run(['observe', 'stop']).status).toBe(0);

    expect(calls()).toMatch(
      /-p js-calc-observe-\d+ --profile observe up -d --build --wait --wait-timeout 120 observe-api observe-prometheus observe-grafana observe-alertmanager observe-receiver/,
    );
    expect(calls()).toMatch(/--profile observe stop observe-api\n/);
    expect(calls()).toMatch(/--profile observe start observe-api\n/);
    expect(calls()).toMatch(
      /--profile observe logs --follow observe-receiver\n/,
    );
    expect(calls()).toMatch(
      /--profile observe stop observe-api observe-prometheus observe-grafana observe-alertmanager observe-receiver/,
    );
    expect(calls()).not.toContain('stop prometheus grafana');
  });

  it('propagates monitoring startup failures without printing success URLs', () => {
    const result = run(['observe', 'start'], { FAIL_DOCKER_MATCH: 'up -d' });

    expect(result.status).toBe(7);
    expect(result.stdout).not.toContain('Grafana:');
  });

  it('requires a token before analysis or build', () => {
    const analysis = run(['analyze']);
    const build = run(['build']);

    expect(analysis.status).not.toBe(0);
    expect(analysis.stderr).toContain('Set SONAR_TOKEN');
    expect(build.status).not.toBe(0);
    expect(build.stderr).toContain('Set SONAR_TOKEN');
    expect(calls()).toBe('');
  });

  it('loads the token file unless an environment token is set', () => {
    mkdirSync(join(directory, '.config', 'js-calc'), { recursive: true });
    writeFileSync(
      join(directory, '.config', 'js-calc', 'sonar-token'),
      'file-token\n',
    );
    mkdirSync(join(directory, 'artifacts', 'coverage'), { recursive: true });
    writeFileSync(
      join(directory, 'artifacts', 'coverage', 'lcov.info'),
      'report',
    );

    expect(run(['analyze'], { EXPECT_SONAR_TOKEN: 'file-token' }).status).toBe(
      0,
    );
    expect(
      run(['analyze'], {
        SONAR_TOKEN: 'env-token',
        EXPECT_SONAR_TOKEN: 'env-token',
      }).status,
    ).toBe(0);
    expect(calls()).not.toContain('file-token');
    expect(calls()).not.toContain('env-token');
  });

  it('fails before running tests if the token file is empty', () => {
    mkdirSync(join(directory, '.config', 'js-calc'), { recursive: true });
    writeFileSync(join(directory, '.config', 'js-calc', 'sonar-token'), '');

    const result = run(['analyze']);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('SonarQube token is empty');
    expect(calls()).toBe('');
  });

  it('runs all tests and coverage before scanning', () => {
    mkdirSync(join(directory, 'artifacts', 'coverage'), { recursive: true });
    mkdirSync(join(directory, 'artifacts', 'allure-runs'));
    writeFileSync(
      join(directory, 'artifacts', 'coverage', 'lcov.info'),
      'report',
    );

    const result = run(['analyze'], { SONAR_TOKEN: 'test-token' });
    expect(result.status).toBe(0);
    expect(calls()).toMatch(
      /npm run test:ui[\s\S]*npm run test:coverage[\s\S]*--profile sonar run --rm --no-deps -e SONAR_TOKEN sonar-scanner/,
    );
    expect(calls()).not.toContain('test-token');
    const logs = readdirSync(join(directory, 'artifacts', 'sonar'));
    expect(logs).toHaveLength(1);
    expect(
      readFileSync(join(directory, 'artifacts', 'sonar', logs[0]), 'utf8'),
    ).toBe('scanner output\nscanner diagnostic\n');
    expect(result.stdout).toContain('scanner output');
  });

  it('does not scan if coverage is missing or tests fail', () => {
    const missing = run(['analyze'], { SONAR_TOKEN: 'test-token' });
    expect(missing.status).not.toBe(0);
    expect(missing.stderr).toContain('missing or empty');
    expect(calls()).not.toContain('sonar-scanner');

    const failure = run(['analyze'], {
      SONAR_TOKEN: 'test-token',
      FAIL_DOCKER_MATCH: 'npm run test:coverage',
    });
    expect(failure.status).toBe(7);
    expect(calls()).not.toContain('sonar-scanner');
  });

  it('propagates scanner failure and blocks the build', () => {
    mkdirSync(join(directory, 'artifacts', 'coverage'), { recursive: true });
    writeFileSync(
      join(directory, 'artifacts', 'coverage', 'lcov.info'),
      'report',
    );

    const result = run(['build'], {
      SONAR_TOKEN: 'test-token',
      FAIL_DOCKER_MATCH: 'sonar-scanner',
    });

    expect(result.status).toBe(7);
    const logs = readdirSync(join(directory, 'artifacts', 'sonar'));
    expect(logs).toHaveLength(1);
    expect(
      readFileSync(join(directory, 'artifacts', 'sonar', logs[0]), 'utf8'),
    ).toContain('scanner diagnostic');
    expect(calls()).not.toContain('npm run build');
    expect(calls()).not.toContain('docker build -t');
  });

  it('does not stop services that were already running', () => {
    const result = run(['run'], {
      DEV_BIND_ADDRESS: '127.0.0.1',
      MOCK_RUNNING: 'yes',
    });

    expect(result.status).toBe(0);
    expect(calls()).toContain('compose up --build --wait api dev');
    expect(calls()).not.toContain('compose stop');
  });

  it('cleans only the named generated outputs', () => {
    mkdirSync(join(directory, 'dist'));
    mkdirSync(join(directory, 'artifacts', 'coverage'), { recursive: true });
    writeFileSync(join(directory, 'artifacts', 'keep.txt'), 'keep');

    expect(run(['clean']).status).toBe(0);
    expect(existsSync(join(directory, 'dist'))).toBe(false);
    expect(existsSync(join(directory, 'artifacts', 'coverage'))).toBe(false);
    expect(existsSync(join(directory, 'artifacts', 'allure-runs'))).toBe(false);
    expect(readFileSync(join(directory, 'artifacts', 'keep.txt'), 'utf8')).toBe(
      'keep',
    );
  });

  it('refuses to clean through a symlinked artifacts directory', () => {
    mkdirSync(join(directory, 'target', 'coverage'), { recursive: true });
    symlinkSync(join(directory, 'target'), join(directory, 'artifacts'));

    const result = run(['clean']);

    expect(result.status).not.toBe(0);
    expect(existsSync(join(directory, 'target', 'coverage'))).toBe(true);
  });
});
