import http from 'k6/http';
import { check, sleep } from 'k6';

const host = __ENV.PERF_API_HOST;
const vus = Number(__ENV.PERF_VUS);
const duration = __ENV.PERF_DURATION;

if (!/^js-calc-perf-\d+-api-\d+$/.test(host)) {
  throw new Error('Performance tests must use the temporary local API');
}
if (!Number.isInteger(vus) || vus < 1) {
  throw new Error('PERF_VUS must be a positive integer');
}
if (!/^[1-9]\d*[sm]$/.test(duration)) {
  throw new Error(
    'PERF_DURATION must be a positive duration in seconds or minutes',
  );
}

export const options = {
  vus,
  duration,
  thresholds: {
    checks: ['rate==1'],
    http_req_failed: ['rate==0'],
    http_req_duration: ['p(90)<15', 'p(95)<25', 'p(99)<35'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'min', 'max'],
};

function hasExpectedResult(response) {
  if (typeof response.body !== 'string') return false;
  try {
    const body = JSON.parse(response.body);
    return body !== null && body.result === 5;
  } catch (error) {
    if (error instanceof SyntaxError) return false;
    throw error;
  }
}

export default function () {
  const response = http.post(
    `http://${host}:3000/api/calculate`,
    JSON.stringify({ operation: 'add', left: 2, right: 3 }),
    { headers: { 'Content-Type': 'application/json' }, timeout: '5s' },
  );
  check(response, {
    'status is 200': (result) => result.status === 200,
    'calculation result is 5': hasExpectedResult,
  });
  sleep(0.1);
}
