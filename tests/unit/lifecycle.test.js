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
case "$*" in *"--profile integration"*) printf 'package image=%s\\n' "\${CALC_PACKAGE_IMAGE:-}" >> "$DOCKER_LOG" ;; esac
if [ "$1" = "info" ]; then
  if [ "\${FAIL_DOCKER_MATCH:-}" = "docker info" ]; then exit 7; fi
  printf '%s\\n' "\${MOCK_DOCKER_ARCH:-x86_64}"; exit 0
fi
case "$*" in *"sonar-scanner"*) printf 'scanner output\\n'; printf 'scanner diagnostic\\n' >&2 ;; esac
if [ -n "\${EXPECT_SONAR_PLATFORM:-}" ] && [ "$2" = "--profile" ] && [ "\${DOCKER_DEFAULT_PLATFORM:-}" != "$EXPECT_SONAR_PLATFORM" ]; then exit 8; fi
if [ -n "\${EXPECT_SONAR_TOKEN:-}" ] && [ "$2" = "--profile" ] && [ "\${SONAR_TOKEN:-}" != "$EXPECT_SONAR_TOKEN" ]; then exit 8; fi
if [ "\${FAIL_DOCKER_ACTION:-}" = "$2" ]; then exit 7; fi
if [ -n "\${FAIL_DOCKER_MATCH:-}" ]; then
  case "$*" in *"$FAIL_DOCKER_MATCH"*) exit "\${FAIL_DOCKER_EXIT:-7}" ;; esac
fi
case "$*" in *"run -d --rm --no-deps --name"*) printf 'test-api-id\\n' ;; esac
previous=
for arg do
  if [ "$previous" = "--iidfile" ] && [ "\${MOCK_MISSING_IMAGE:-}" != "yes" ]; then printf 'sha256:packaged-image\\n' > "$arg"; fi
  case "$arg" in
    INTEGRATION_RESULTS_DIR=/workspace/*)
      report_dir="\${arg#INTEGRATION_RESULTS_DIR=/workspace/}"
      mkdir -p "$report_dir"
      printf '<testsuites/>\\n' > "$report_dir/results.xml"
      ;;
    /results/*.json)
      mkdir -p artifacts/performance
      printf '{}\\n' > "artifacts/performance/\${arg##*/}"
      ;;
  esac
  previous=$arg
done
case "$*" in
  *"npm run test:coverage"*)
    if [ "\${MOCK_COVERAGE:-}" = "yes" ]; then
      mkdir -p artifacts/coverage
      printf 'report\\n' > artifacts/coverage/lcov.info
    fi
    ;;
esac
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
        FAIL_DOCKER_EXIT: '',
        MOCK_RUNNING: '',
        MOCK_COVERAGE: '',
        MOCK_MISSING_IMAGE: '',
        MOCK_DOCKER_ARCH: '',
        EXPECT_SONAR_PLATFORM: '',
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

  it('documents the chained commands and individual test prerequisites', () => {
    const result = run(['help']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      'package             Run build once, integration, k6, and alert-rule tests',
    );
    expect(result.stdout).toContain('perftest            Run build and k6');
    expect(result.stdout).toContain('test unit           Run unit tests.');
    expect(result.stdout).toContain(
      'core/unit/api/ui/coverage/report include check',
    );
    expect(calls()).toBe('');
  });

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

  it('runs the local CI sequence in a disposable development container', () => {
    expect(run(['ci']).status).toBe(0);
    expect(calls()).toMatch(
      /compose config --quiet[\s\S]*compose build dev[\s\S]*run --rm --no-deps dev sh -c[\s\S]*npm run check &&[\s\S]*npm run test:report &&[\s\S]*npm run test:coverage &&[\s\S]*npm run build/,
    );
    expect(calls()).not.toContain('sonar-scanner');
  });

  it('propagates failures in the local CI sequence', () => {
    expect(
      run(['ci'], { FAIL_DOCKER_MATCH: 'npm run test:report' }).status,
    ).toBe(7);
  });

  it('builds and tests the packaged API without the rest of the build chain', () => {
    expect(run(['perf', 'check']).status).toBe(0);
    expect(calls()).toMatch(
      /build -t js-calc-api:local[\s\S]*PERF_PROBE=api[\s\S]*summary-export[\s\S]*down --remove-orphans/,
    );
    expect(calls()).toContain('package image=sha256:packaged-image');
    expect(calls()).not.toContain('sonar-scanner');
    expect(calls()).not.toContain('npm run check');
  });

  it('propagates performance failures and removes the temporary deployment', () => {
    expect(
      run(['perf', 'check'], { FAIL_DOCKER_MATCH: 'summary-export' }).status,
    ).toBe(7);
    expect(calls()).toContain('down --remove-orphans');
  });

  it('runs alert rule tests and propagates failures', () => {
    expect(run(['test', 'alerts']).status).toBe(0);
    expect(calls()).toMatch(
      /run --rm --entrypoint promtool -v .*\/monitoring\/observe:\/etc\/prometheus:ro prom\/prometheus:v3\.5\.0 test rules \/etc\/prometheus\/alerts\.test\.yml/,
    );
    expect(
      run(['test', 'alerts'], { FAIL_DOCKER_MATCH: 'promtool' }).status,
    ).toBe(7);
  });

  it('starts and stops only the local SonarQube service', () => {
    expect(run(['sonar', 'start']).status).toBe(0);
    expect(run(['sonar', 'stop']).status).toBe(0);
    expect(calls()).toContain('compose --profile sonar up -d sonarqube\n');
    expect(calls()).toContain('compose --profile sonar stop sonarqube\n');
  });

  it('uses the Docker daemon native architecture for the SonarQube server', () => {
    const result = run(['sonar', 'start'], {
      MOCK_DOCKER_ARCH: 'aarch64',
      DOCKER_DEFAULT_PLATFORM: 'linux/amd64',
      EXPECT_SONAR_PLATFORM: 'linux/arm64',
    });

    expect(result.status).toBe(0);
    expect(calls()).toContain('compose --profile sonar up -d sonarqube');
  });

  it.each([
    [[], 'compose logs --follow --tail=0 api'],
    [['ui'], 'compose logs --follow --tail=0 dev'],
    [['all'], 'compose logs --follow --tail=0 api dev'],
    [['observe-api'], '--profile observe logs --follow --tail=0 observe-api'],
    [['alerts'], '--profile observe logs --follow observe-receiver'],
    [['sonar'], '--profile sonar logs --follow sonarqube'],
  ])('follows the requested logs for %s', (args, expected) => {
    expect(run(['logs', ...args]).status).toBe(0);
    expect(calls()).toContain(expected);
  });

  it('rejects invalid log and SonarQube arguments without calling Docker', () => {
    expect(run(['logs', 'api', 'extra']).status).toBe(2);
    expect(run(['logs', 'unknown']).status).toBe(2);
    expect(run(['sonar', 'unknown']).status).toBe(2);
    expect(calls()).toBe('');
  });

  it.each([
    [['logs', 'observe-api'], 'observe-api'],
    [['sonar', 'start'], 'up -d sonarqube'],
    [['stop'], 'stop api dev'],
  ])('propagates Docker errors for %s', (args, failure) => {
    expect(run(args, { FAIL_DOCKER_MATCH: failure }).status).toBe(7);
  });

  it('stops development services and restarts only the development API', () => {
    expect(run(['stop']).status).toBe(0);
    expect(run(['restart']).status).toBe(0);
    expect(calls()).toContain('compose stop api dev\n');
    expect(calls()).toContain('compose restart api\n');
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

  it('runs integration tests after updating schemas and packaging', () => {
    expect(
      run(['test'], { SONAR_TOKEN: 'test-token', MOCK_COVERAGE: 'yes' }).status,
    ).toBe(0);
    expect(calls()).toMatch(
      /-v .*\/schema:\/workspace\/schema.*npm run openapi:generate[\s\S]*build -t js-calc-api:local[\s\S]*npm run test:ui[\s\S]*integration-api integration-ui[\s\S]*dev npx playwright test/,
    );
    expect(calls()).not.toContain('PERF_PROBE=api');
    expect(calls()).not.toContain('promtool');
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

  it('runs checks and unit coverage without cleaning or requiring SonarQube', () => {
    mkdirSync(join(directory, 'dist'));
    writeFileSync(join(directory, 'dist', 'old.txt'), 'old');
    expect(run(['unit'], { MOCK_COVERAGE: 'yes' }).status).toBe(0);
    expect(existsSync(join(directory, 'dist', 'old.txt'))).toBe(true);
    expect(calls()).toMatch(/compose build dev[\s\S]*npm run test:coverage/);
    expect(calls()).not.toContain('sonarqube');
  });

  it.each([
    'npm run test:coverage',
    'npm run build',
    'dev npx playwright test',
    'PERF_PROBE=api',
    'promtool',
  ])('stops the full workflow when %s fails', (failedCommand) => {
    const result = run(['package'], {
      SONAR_TOKEN: 'test-token',
      MOCK_COVERAGE: 'yes',
      FAIL_DOCKER_MATCH: failedCommand,
    });

    expect(result.status).toBe(7);
    if (
      failedCommand !== 'npm run test:coverage' &&
      failedCommand !== 'npm run build'
    ) {
      expect(calls()).toContain('down --remove-orphans');
    }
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

  it('requires a token for standalone analysis but warns and continues packaging', () => {
    mkdirSync(join(directory, 'dist'));
    const analysis = run(['sonar']);
    const packageResult = run(['package'], { MOCK_COVERAGE: 'yes' });

    expect(analysis.status).not.toBe(0);
    expect(analysis.stderr).toContain('Set SONAR_TOKEN');
    expect(packageResult.status).toBe(0);
    expect(packageResult.stderr).toContain('Set SONAR_TOKEN');
    expect(packageResult.stderr).toContain(
      'Workflow completed without a passed SonarQube quality gate',
    );
    expect(existsSync(join(directory, 'dist'))).toBe(true);
    expect(calls()).toContain('summary-export');
    expect(calls()).not.toContain('sonar-scanner');
  });

  it('still stops if a later test fails after a Sonar warning', () => {
    const result = run(['package'], {
      MOCK_COVERAGE: 'yes',
      FAIL_DOCKER_MATCH: 'dev npx playwright test',
    });
    expect(result.status).toBe(7);
    expect(result.stderr).toContain('SonarQube failed');
    expect(calls()).toContain('down --remove-orphans');
    expect(calls()).not.toContain('PERF_PROBE=api');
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

    expect(
      run(['sonar'], {
        EXPECT_SONAR_TOKEN: 'file-token',
        MOCK_COVERAGE: 'yes',
      }).status,
    ).toBe(0);
    expect(
      run(['sonar'], {
        SONAR_TOKEN: 'env-token',
        EXPECT_SONAR_TOKEN: 'env-token',
        MOCK_COVERAGE: 'yes',
      }).status,
    ).toBe(0);
    expect(calls()).not.toContain('file-token');
    expect(calls()).not.toContain('env-token');
  });

  it('fails before running tests if the token file is empty', () => {
    mkdirSync(join(directory, '.config', 'js-calc'), { recursive: true });
    writeFileSync(join(directory, '.config', 'js-calc', 'sonar-token'), '');

    const result = run(['sonar']);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('SonarQube token is empty');
    expect(calls()).toBe('');
  });

  it('runs each full workflow stage once for package', () => {
    mkdirSync(join(directory, 'artifacts', 'coverage'), { recursive: true });
    mkdirSync(join(directory, 'artifacts', 'allure-runs'));
    writeFileSync(
      join(directory, 'artifacts', 'coverage', 'lcov.info'),
      'report',
    );

    const result = run(['package'], {
      SONAR_TOKEN: 'test-token',
      MOCK_COVERAGE: 'yes',
    });
    expect(result.status).toBe(0);
    expect(calls()).toMatch(
      /npm run test:coverage[\s\S]*up -d sonarqube[\s\S]*api\/system\/status[\s\S]*sonar-scanner[\s\S]*npm run build[\s\S]*build -t js-calc-api:local[\s\S]*npm run test:ui[\s\S]*integration-api integration-ui[\s\S]*dev npx playwright test[\s\S]*down --remove-orphans[\s\S]*PERF_PROBE=api[\s\S]*summary-export[\s\S]*down --remove-orphans[\s\S]*promtool/,
    );
    expect(calls().match(/build -t js-calc-api:local/g)).toHaveLength(1);
    expect(calls()).toContain('run --rm sha256:packaged-image');
    expect(calls()).toContain('package image=sha256:packaged-image');
    expect(
      readdirSync(join(directory, 'artifacts', 'integration')),
    ).toHaveLength(1);
    expect(
      readdirSync(join(directory, 'artifacts', 'performance')),
    ).toHaveLength(1);
    expect(calls()).not.toContain('test-token');
    const logs = readdirSync(join(directory, 'artifacts', 'sonar'));
    expect(logs).toHaveLength(1);
    expect(
      readFileSync(join(directory, 'artifacts', 'sonar', logs[0]), 'utf8'),
    ).toBe('scanner output\nscanner diagnostic\n');
    expect(result.stdout).toContain('scanner output');
    expect(result.stderr).not.toContain('WARNING:');
  });

  it('does not scan if coverage is missing or tests fail', () => {
    const missing = run(['sonar'], { SONAR_TOKEN: 'test-token' });
    expect(missing.status).not.toBe(0);
    expect(missing.stderr).toContain('missing or empty');
    expect(calls()).not.toContain('sonar-scanner');

    const failure = run(['sonar'], {
      SONAR_TOKEN: 'test-token',
      FAIL_DOCKER_MATCH: 'npm run test:coverage',
    });
    expect(failure.status).toBe(7);
    expect(calls()).not.toContain('sonar-scanner');
  });

  it('reports scanner failure but continues packaging', () => {
    mkdirSync(join(directory, 'artifacts', 'coverage'), { recursive: true });
    writeFileSync(
      join(directory, 'artifacts', 'coverage', 'lcov.info'),
      'report',
    );

    const result = run(['package'], {
      SONAR_TOKEN: 'test-token',
      MOCK_COVERAGE: 'yes',
      FAIL_DOCKER_MATCH: 'sonar-scanner',
    });

    expect(result.status).toBe(0);
    expect(result.stderr).toContain('SonarQube failed (exit 7)');
    expect(result.stderr).toContain(
      'Workflow completed without a passed SonarQube quality gate',
    );
    const logs = readdirSync(join(directory, 'artifacts', 'sonar'));
    expect(logs).toHaveLength(1);
    expect(
      readFileSync(join(directory, 'artifacts', 'sonar', logs[0]), 'utf8'),
    ).toContain('scanner diagnostic');
    expect(calls()).toContain('integration-api integration-ui');
    expect(calls()).toContain('summary-export');
  });

  it.each(['docker info', 'up -d sonarqube', 'api/system/status'])(
    'reports a Sonar startup failure and continues without scanning: %s',
    (failedCommand) => {
      const result = run(['build'], {
        SONAR_TOKEN: 'test-token',
        MOCK_COVERAGE: 'yes',
        FAIL_DOCKER_MATCH: failedCommand,
      });
      expect(result.status).toBe(0);
      expect(result.stderr).toContain('SonarQube failed (exit 7)');
      expect(calls()).not.toContain('sonar-scanner');
      expect(calls()).toContain('build -t js-calc-api:local');
    },
  );

  it('keeps standalone Sonar scanner failures blocking', () => {
    const result = run(['sonar'], {
      SONAR_TOKEN: 'test-token',
      MOCK_COVERAGE: 'yes',
      FAIL_DOCKER_MATCH: 'sonar-scanner',
    });
    expect(result.status).toBe(7);
    expect(result.stderr).not.toContain('continuing');
  });

  it.each(['130', '143'])('stops on Sonar interruption %s', (signalStatus) => {
    const result = run(['package'], {
      SONAR_TOKEN: 'test-token',
      MOCK_COVERAGE: 'yes',
      FAIL_DOCKER_MATCH: 'api/system/status',
      FAIL_DOCKER_EXIT: signalStatus,
    });
    expect(result.status).toBe(Number(signalStatus));
    expect(calls()).not.toContain('sonar-scanner');
    expect(calls()).not.toContain('build -t js-calc-api:local');
  });

  it('runs performance without integration', () => {
    expect(
      run(['perftest'], {
        SONAR_TOKEN: 'test-token',
        MOCK_COVERAGE: 'yes',
      }).status,
    ).toBe(0);
    expect(calls()).toMatch(
      /sonar-scanner[\s\S]*build -t js-calc-api:local[\s\S]*PERF_PROBE=api[\s\S]*summary-export[\s\S]*down --remove-orphans/,
    );
    expect(calls()).not.toContain('integration-api integration-ui');
    expect(calls()).not.toContain('dev npx playwright test');
    expect(calls()).not.toContain('npm run test:ui');
  });

  it('builds a candidate without running integration or performance', () => {
    expect(
      run(['build'], { SONAR_TOKEN: 'test-token', MOCK_COVERAGE: 'yes' })
        .status,
    ).toBe(0);
    expect(calls()).toMatch(
      /sonar-scanner[\s\S]*build -t js-calc-api:local[\s\S]*run --rm sha256:packaged-image/,
    );
    expect(calls()).not.toContain('dev npx playwright test');
    expect(calls()).not.toContain('PERF_PROBE=api');
  });

  it('rejects extra perftest arguments without calling Docker', () => {
    expect(run(['perftest', 'extra']).status).toBe(2);
    expect(calls()).toBe('');
  });

  it.each([
    [['analyze']],
    [['integration']],
    [['perf', 'run']],
    [['test', 'all']],
    [['sonar', 'analysis']],
    [['verify']],
  ])('rejects retired command %s', (command) => {
    expect(run(command).status).toBe(2);
    expect(calls()).toBe('');
  });

  it('cleans up after an integration deployment fails to start', () => {
    const result = run(['test'], {
      SONAR_TOKEN: 'test-token',
      MOCK_COVERAGE: 'yes',
      FAIL_DOCKER_MATCH: 'up -d --build --wait',
    });
    expect(result.status).toBe(7);
    expect(calls()).toMatch(/up -d --build --wait[\s\S]*down --remove-orphans/);
  });

  it('fails if cleanup fails after successful integration tests', () => {
    const result = run(['test'], {
      SONAR_TOKEN: 'test-token',
      MOCK_COVERAGE: 'yes',
      FAIL_DOCKER_MATCH: 'down --remove-orphans',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'Failed to remove the temporary integration deployment.',
    );
    expect(
      readdirSync(join(directory, 'artifacts', 'integration')),
    ).toHaveLength(1);
  });

  it('fails without an image ID and removes the temporary image marker', () => {
    const result = run(['package'], {
      SONAR_TOKEN: 'test-token',
      MOCK_COVERAGE: 'yes',
      MOCK_MISSING_IMAGE: 'yes',
      TMPDIR: directory,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'Could not determine the packaged API image ID.',
    );
    expect(calls()).not.toContain('run --rm sha256:packaged-image');
    expect(
      readdirSync(directory).filter((name) =>
        name.startsWith('js-calc-image-'),
      ),
    ).toEqual([]);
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
