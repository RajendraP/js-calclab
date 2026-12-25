import http from 'k6/http';
import { sleep } from 'k6';
import execution from 'k6/execution';

export const options = { vus: 1, iterations: 1 };

export default function () {
  const mode = __ENV.PERF_PROBE || 'ready';
  const host = __ENV.PERF_API_HOST;
  const runId = __ENV.PERF_RUN_ID;
  if (
    (mode === 'ready' || mode === 'api') &&
    !/^js-calc-perf-\d+-api-\d+$/.test(host)
  ) {
    execution.test.abort('Invalid temporary API hostname');
  }
  if (mode === 'metrics' && !/^\d{8}T\d{6}Z-\d+$/.test(runId)) {
    execution.test.abort('Invalid performance run ID');
  }
  if (mode !== 'ready' && mode !== 'api' && mode !== 'metrics') {
    execution.test.abort('Invalid probe mode');
  }

  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (mode === 'ready' || mode === 'api') {
      const responses = [
        http.get(`http://${host}:3000/openapi.json`, { timeout: '2s' }),
      ];
      if (mode === 'ready') {
        responses.push(
          http.get('http://prometheus:9090/-/ready', { timeout: '2s' }),
          http.get('http://grafana:3000/api/health', { timeout: '2s' }),
        );
      }
      if (responses.every((response) => response.status === 200)) return;
    } else {
      const names = ['k6_http_reqs_total', 'k6_http_req_duration_p95'];
      const available = names.every((name) => {
        const query = encodeURIComponent(`${name}{run_id="${runId}"}`);
        const response = http.get(
          `http://prometheus:9090/api/v1/query?query=${query}`,
          { timeout: '2s' },
        );
        return (
          response.status === 200 &&
          response.json('status') === 'success' &&
          response.json('data.result').length > 0
        );
      });
      if (available) return;
    }
    sleep(1);
  }
  execution.test.abort(`Performance ${mode} probe timed out`);
}
