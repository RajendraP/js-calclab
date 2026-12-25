import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const runsDirectory = resolve('artifacts/allure-runs');
mkdirSync(runsDirectory, { recursive: true });
const runDirectory = mkdtempSync(join(runsDirectory, 'run-'));
const resultsDirectory = join(runDirectory, 'results');
const reportDirectory = join(runDirectory, 'report');
mkdirSync(resultsDirectory);

if (process.env.GITHUB_OUTPUT) {
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `report_dir=${relative(process.cwd(), runDirectory)}\n`,
  );
}

/** @param {string[]} args */
function run(args) {
  /** @type {NodeJS.ProcessEnv} */
  const env = { ...process.env, JS_CALC_ALLURE_RESULTS_DIR: resultsDirectory };
  delete env.GITHUB_OUTPUT;
  const result = spawnSync('npm', args, {
    stdio: 'inherit',
    env,
  });
  if (result.error) {
    console.error(
      `Could not run npm ${args.join(' ')}: ${result.error.message}`,
    );
  } else if (result.status !== 0) {
    console.error(
      `npm ${args.join(' ')} failed (${result.status ?? result.signal}).`,
    );
  }
  return result.status === 0;
}

let passed = true;
for (const suite of ['unit', 'api']) {
  const success = run([
    'run',
    `test:${suite}`,
    '--',
    '--reporter=default',
    '--reporter=junit',
    '--reporter=json',
    ...(process.env.GITHUB_ACTIONS === 'true'
      ? ['--reporter=github-actions']
      : []),
    `--outputFile.junit=${join(resultsDirectory, `${suite}.xml`)}`,
    `--outputFile.json=${join(runDirectory, `${suite}.json`)}`,
  ]);
  if (!success) passed = false;
}
if (!run(['run', 'test:ui'])) passed = false;

const generated = run([
  'exec',
  '--',
  'allure',
  'awesome',
  resultsDirectory,
  '--single-file',
  '--output',
  reportDirectory,
]);
const report = join(reportDirectory, 'index.html');
if (!generated || !existsSync(report)) {
  console.error('Allure did not generate the expected report.');
  process.exitCode = 1;
} else {
  console.log(`Allure report: ${relative(process.cwd(), report)}`);
  if (!passed) process.exitCode = 1;
}
