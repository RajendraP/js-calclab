import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * @param {string} directory
 * @param {Record<string, string | undefined>} environment
 */
export function createPerformanceSummary(directory, environment) {
  const status = environment.PERFORMANCE || 'not run';
  const lines = ['## Performance results', '', `Result: **${status}**`, ''];
  const files = existsSync(directory)
    ? readdirSync(directory).filter((file) => file.endsWith('.json'))
    : [];
  if (files.length === 0) {
    if (status === 'success') {
      throw new Error('Performance test succeeded without a k6 summary');
    }
    lines.push('No k6 summary is available; see the workflow logs.');
  } else {
    if (files.length !== 1) {
      throw new Error('Expected exactly one k6 summary');
    }
    const report = JSON.parse(readFileSync(join(directory, files[0]), 'utf8'));
    const duration = report.metrics?.http_req_duration;
    const failed = report.metrics?.http_req_failed?.value;
    const count = report.metrics?.http_reqs?.count;
    const values = [
      duration?.['p(90)'],
      duration?.['p(95)'],
      duration?.['p(99)'],
      failed,
      count,
    ];
    if (
      !values.every(
        (value) => typeof value === 'number' && Number.isFinite(value),
      )
    ) {
      throw new Error('Invalid k6 performance summary');
    }
    const latencyRows = [90, 95, 99].map((percentile) => {
      const pattern = new RegExp(`^p\\(${percentile}\\)<(\\d+(?:\\.\\d+)?)$`);
      const matches = Object.keys(duration.thresholds || {})
        .map((threshold) => threshold.match(pattern))
        .filter((match) => match !== null);
      if (matches.length !== 1) {
        throw new Error(
          `Missing or ambiguous p${percentile} latency threshold`,
        );
      }
      return `| p${percentile} latency | ${duration[`p(${percentile})`].toFixed(2)} ms | < ${matches[0][1]} ms |`;
    });
    lines.push(
      '| Metric | Result | Limit |',
      '| --- | ---: | ---: |',
      ...latencyRows,
      `| HTTP failure rate | ${(failed * 100).toFixed(2)}% | 0% |`,
      `| Requests | ${count} | — |`,
    );
  }
  lines.push(
    '',
    environment.ARTIFACT_URL
      ? `[Download the k6 summary](${environment.ARTIFACT_URL})`
      : 'No performance artifact was uploaded.',
  );
  return `${lines.join('\n')}\n`;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const summary = createPerformanceSummary(
    process.env.PERFORMANCE_REPORT_DIR || 'artifacts/performance',
    process.env,
  );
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
