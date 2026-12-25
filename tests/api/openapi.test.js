import { describe, expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import SwaggerParser from '@apidevtools/swagger-parser';
import Ajv from 'ajv';
import { load } from 'js-yaml';
import request from 'supertest';
import app from '../../src/api/app.js';

describe('API documentation', () => {
  it.each([
    ['json', JSON.parse],
    ['yaml', load],
  ])(
    'serves the same document as the generated %s file',
    async (extension, parse) => {
      const schema = parse(
        await readFile(
          new URL(`../../schema/openapi.${extension}`, import.meta.url),
          'utf8',
        ),
      );
      const response = await request(app).get('/openapi.json').expect(200);
      expect(
        response.body,
        'Regenerate the OpenAPI files after changing API annotations',
      ).toEqual(schema);
    },
  );

  it('serves a valid OpenAPI document consistent with calculator responses', async () => {
    const response = await request(app)
      .get('/openapi.json')
      .expect('Content-Type', /json/)
      .expect(200);
    const document = response.body;
    await expect(SwaggerParser.validate(document)).resolves.toBeDefined();
    expect(document.servers).toContainEqual({
      url: 'http://localhost:3000',
      description: 'Local API',
    });

    const operation = document.paths['/api/calculate'].post;
    const ajv = new Ajv();
    const validateRequest = ajv.compile(
      operation.requestBody.content['application/json'].schema,
    );
    expect(
      operation.requestBody.content['application/json'].schema.properties
        .operation.enum,
    ).toEqual(['add', 'subtract', 'multiply', 'divide']);
    expect(validateRequest({ operation: 'add', left: 2, right: 3 })).toBe(true);
    expect(validateRequest({ operation: 'power', left: 2, right: 3 })).toBe(
      false,
    );
    expect(validateRequest({ operation: 'add', left: 2 })).toBe(false);

    const success = await request(app)
      .post('/api/calculate')
      .send({ operation: 'add', left: 2, right: 3 })
      .expect(200);
    const error = await request(app)
      .post('/api/calculate')
      .send({ operation: 'divide', left: 1, right: 0 })
      .expect(400);
    const overflow = await request(app)
      .post('/api/calculate')
      .send({ operation: 'multiply', left: 1e308, right: 2 })
      .expect(400);
    const malformed = await request(app)
      .post('/api/calculate')
      .set('Content-Type', 'application/json')
      .send('{"operation":')
      .expect(400);

    for (const result of [success, error, overflow, malformed]) {
      const schema =
        operation.responses[result.status].content['application/json'].schema;
      expect(ajv.validate(schema, result.body)).toBe(true);
    }
  });

  it('serves Swagger UI configured to load the local document', async () => {
    const page = await request(app).get('/api-docs').redirects(1).expect(200);
    expect(page.headers['content-type']).toMatch(/html/);
    expect(page.text).toContain('swagger-ui-init.js');

    const initializer = await request(app)
      .get('/api-docs/swagger-ui-init.js')
      .expect(200);
    expect(initializer.text).toContain('/openapi.json');
    await request(app).get('/api-docs/swagger-ui-bundle.js').expect(200);
  });

  it('logs the full path of a mounted Swagger UI asset', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await request(app).get('/api-docs/swagger-ui-init.js').expect(200);
      expect(JSON.parse(log.mock.calls[0][0]).path).toBe(
        '/api-docs/swagger-ui-init.js',
      );
    } finally {
      log.mockRestore();
    }
  });
});
