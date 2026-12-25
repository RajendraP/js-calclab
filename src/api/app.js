import express from 'express';
import swaggerJSDoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import { fileURLToPath } from 'node:url';
import { calculate, CalculationError } from './calculator.js';
import { createCorsMiddleware } from './cors.js';
import { createMetrics } from './metrics.js';

const app = express();
app.disable('x-powered-by');

if (process.env.METRICS_ENABLED === 'true') {
  const metrics = createMetrics();
  app.get('/metrics', async (_req, res) => {
    res.set('Content-Type', metrics.registry.contentType);
    res.end(await metrics.registry.metrics());
  });
  app.use(metrics.middleware);
}

export const openapiDocument = swaggerJSDoc({
  definition: {
    openapi: '3.0.3',
    info: { title: 'Calculator API', version: '0.1.0' },
    servers: [{ url: 'http://localhost:3000', description: 'Local API' }],
  },
  apis: [fileURLToPath(import.meta.url)],
  failOnErrors: true,
});

app.use((req, res, next) => {
  const start = performance.now();
  const path = req.path;
  res.on('finish', () => {
    console.log(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        method: req.method,
        path,
        status: res.statusCode,
        durationMs: Math.round(performance.now() - start),
      }),
    );
  });
  next();
});

app.use(
  '/api/calculate',
  createCorsMiddleware(process.env.CORS_ALLOWED_ORIGINS || ''),
);
app.use(express.json({ strict: false }));

app.get('/openapi.json', (_req, res) => res.json(openapiDocument));
app.use(
  '/api-docs',
  swaggerUi.serve,
  swaggerUi.setup(null, { swaggerOptions: { url: '/openapi.json' } }),
);

/**
 * @openapi
 * /api/calculate:
 *   post:
 *     summary: Calculate a result
 *     description: Uses JavaScript floating-point arithmetic without rounding.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [operation, left, right]
 *             properties:
 *               operation:
 *                 type: string
 *                 enum: [add, subtract, multiply, divide]
 *               left:
 *                 type: number
 *                 description: A finite number.
 *               right:
 *                 type: number
 *                 description: A finite number; must not be positive or negative zero when dividing.
 *           example:
 *             operation: add
 *             left: 2
 *             right: 3
 *     responses:
 *       '200':
 *         description: The finite calculation result.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [result]
 *               properties:
 *                 result:
 *                   type: number
 *             example:
 *               result: 5
 *       '400':
 *         description: Malformed JSON, invalid or missing fields, division by zero, or a non-finite result.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [error]
 *               properties:
 *                 error:
 *                   type: string
 *             example:
 *               error: Cannot divide by zero
 */
app.post('/api/calculate', (req, res, next) => {
  try {
    return res.json({ result: calculate(req.body) });
  } catch (error) {
    if (error instanceof CalculationError) {
      return res.status(400).json({ error: error.message });
    }
    return next(error);
  }
});

/** @type {import('express').ErrorRequestHandler} */
const handleError = (error, _req, res, next) => {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON' });
  }
  return next(error);
};

app.use(handleError);

export default app;
