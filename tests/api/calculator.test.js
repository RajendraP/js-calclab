import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import app from '../../src/api/app.js';

describe('POST /api/calculate', () => {
  it.each([
    [{ operation: 'add', left: 2, right: 3 }, 200],
    [{ operation: 'divide', left: 1, right: 0 }, 400],
  ])(
    'does not disclose the framework on a %s response',
    async (body, status) => {
      const response = await request(app)
        .post('/api/calculate')
        .send(body)
        .expect(status);

      expect(response.headers['x-powered-by']).toBeUndefined();
    },
  );

  it.each([
    [
      'successful',
      '{"operation":"add","left":2,"right":3,"private":"secret"}',
      200,
    ],
    ['malformed', '{"private":"secret"', 400],
  ])(
    'logs a %s request without its body or query string',
    async (_label, body, status) => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      try {
        const before = Date.now();
        await request(app)
          .post('/api/calculate?token=secret')
          .set('Content-Type', 'application/json')
          .send(body)
          .expect(status);

        expect(log).toHaveBeenCalledOnce();
        const entry = JSON.parse(log.mock.calls[0][0]);
        expect(entry).toEqual({
          timestamp: expect.any(String),
          method: 'POST',
          path: '/api/calculate',
          status,
          durationMs: expect.any(Number),
        });
        const timestamp = new Date(entry.timestamp);
        expect(timestamp.toISOString()).toBe(entry.timestamp);
        expect(timestamp.getTime()).toBeGreaterThanOrEqual(before);
        expect(timestamp.getTime()).toBeLessThanOrEqual(Date.now());
        expect(entry.durationMs).toBeGreaterThanOrEqual(0);
      } finally {
        log.mockRestore();
      }
    },
  );

  it.each([
    ['add', 2, 3, 5],
    ['subtract', 2, 3, -1],
    ['multiply', -2, 3, -6],
    ['divide', 9, 3, 3],
    ['add', 0.1, 0.2, 0.30000000000000004],
  ])(
    'returns the result for %s with %s and %s',
    async (operation, left, right, result) => {
      const response = await request(app)
        .post('/api/calculate')
        .send({ operation, left, right })
        .expect('Content-Type', /json/)
        .expect(200);

      expect(response.body).toEqual({ result });
    },
  );

  it.each([
    [{ operation: 'divide', left: 1, right: 0 }, 'Cannot divide by zero'],
    [
      { operation: 'add', left: '2', right: 3 },
      'Both operands must be finite numbers',
    ],
    [{ operation: 'add', left: 2 }, 'Both operands must be finite numbers'],
    [{ operation: 'power', left: 2, right: 3 }, 'Invalid operation'],
    [{ operation: 'multiply', left: 1e308, right: 2 }, 'Result must be finite'],
    [[], 'Request body must be an object'],
  ])('rejects invalid request %#', async (body, error) => {
    const response = await request(app)
      .post('/api/calculate')
      .send(body)
      .expect('Content-Type', /json/)
      .expect(400);

    expect(response.body).toEqual({ error });
  });

  it('rejects malformed JSON', async () => {
    const response = await request(app)
      .post('/api/calculate')
      .set('Content-Type', 'application/json')
      .send('{"operation":')
      .expect(400);

    expect(response.body).toEqual({ error: 'Invalid JSON' });
  });

  it('rejects a JSON value that is not an object', async () => {
    const response = await request(app)
      .post('/api/calculate')
      .set('Content-Type', 'application/json')
      .send('null')
      .expect(400);

    expect(response.body).toEqual({ error: 'Request body must be an object' });
  });

  it('rejects JSON numbers that exceed the finite range', async () => {
    const response = await request(app)
      .post('/api/calculate')
      .set('Content-Type', 'application/json')
      .send('{"operation":"add","left":1e309,"right":1}')
      .expect(400);

    expect(response.body).toEqual({
      error: 'Both operands must be finite numbers',
    });
  });
});
