import { Counter, Histogram, Registry } from 'prom-client';

export function createMetrics() {
  const registry = new Registry();
  const labelNames = ['method', 'route', 'status_code'];
  const requests = new Counter({
    name: 'calculator_http_requests_total',
    help: 'Completed HTTP requests.',
    labelNames,
    registers: [registry],
  });
  const duration = new Histogram({
    name: 'calculator_http_request_duration_seconds',
    help: 'Completed HTTP request duration in seconds.',
    labelNames,
    registers: [registry],
  });
  const methods = new Set([
    'GET',
    'HEAD',
    'POST',
    'PUT',
    'PATCH',
    'DELETE',
    'OPTIONS',
  ]);

  /** @type {import('express').RequestHandler} */
  const middleware = (req, res, next) => {
    const method = methods.has(req.method) ? req.method : 'OTHER';
    const route = /^\/api\/calculate\/?$/i.test(req.path)
      ? '/api/calculate'
      : 'other';
    const stop = duration.startTimer({ method, route });
    res.once('finish', () => {
      const status_code = String(res.statusCode);
      requests.inc({ method, route, status_code });
      stop({ status_code });
    });
    next();
  };

  return { registry, middleware };
}
