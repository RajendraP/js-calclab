import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

describe('optional API metrics', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('does not expose metrics by default', async () => {
    vi.stubEnv('METRICS_ENABLED', '');
    const { default: app } = await import('../../src/api/app.js');

    await request(app).get('/metrics').expect(404);
  });

  it('counts completed requests and durations without exposing arbitrary paths', async () => {
    vi.stubEnv('METRICS_ENABLED', 'true');
    const { default: app } = await import('../../src/api/app.js');

    await request(app)
      .post('/api/calculate')
      .send({ operation: 'add', left: 2, right: 3 })
      .expect(200);
    await request(app)
      .post('/api/calculate')
      .send({ operation: 'divide', left: 2, right: 0 })
      .expect(400);
    await request(app).get('/private-value').expect(404);

    await request(app).get('/metrics').expect(200);
    const response = await request(app).get('/metrics').expect(200);
    expect(response.headers['content-type']).toMatch(/^text\/plain/);
    expect(response.text).toContain(
      'calculator_http_requests_total{method="POST",route="/api/calculate",status_code="200"} 1',
    );
    expect(response.text).toContain(
      'calculator_http_requests_total{method="POST",route="/api/calculate",status_code="400"} 1',
    );
    expect(response.text).toContain(
      'calculator_http_request_duration_seconds_count{method="POST",route="/api/calculate",status_code="200"} 1',
    );
    expect(response.text).toContain('route="other"');
    expect(response.text).not.toContain('private-value');
    expect(response.text).not.toContain('route="/metrics"');
    expect(response.text).not.toContain(
      'calculator_http_requests_total{method="GET",route="other",status_code="200"}',
    );
  });
});
