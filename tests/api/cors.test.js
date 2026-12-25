import { describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createCorsMiddleware } from '../../src/api/cors.js';

const app = express();
app.use('/api/calculate', createCorsMiddleware('https://example.github.io'));
app.post('/api/calculate', (_req, res) => res.json({ result: 5 }));

describe('calculator CORS', () => {
  it('allows the configured origin to send JSON requests', async () => {
    const response = await request(app)
      .options('/api/calculate')
      .set('Origin', 'https://example.github.io')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type')
      .expect(204);

    expect(response.headers['access-control-allow-origin']).toBe(
      'https://example.github.io',
    );
    expect(response.headers['access-control-allow-methods']).toBe('POST');
    expect(response.headers['access-control-allow-headers']).toBe(
      'Content-Type',
    );
    expect(response.headers.vary).toContain('Origin');

    await request(app)
      .post('/api/calculate')
      .set('Origin', 'https://example.github.io')
      .expect('Access-Control-Allow-Origin', 'https://example.github.io')
      .expect(200);
  });

  it('does not allow unconfigured origins', async () => {
    const response = await request(app)
      .options('/api/calculate')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST')
      .expect(204);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it.each(['*', 'https://example.com/path', 'not-an-origin'])(
    'rejects invalid configured origin %s',
    (origin) => {
      expect(() => createCorsMiddleware(origin)).toThrow('Invalid CORS origin');
    },
  );
});
