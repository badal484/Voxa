import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(() => ctx.close());

describe('app', () => {
  it('reports liveness and readiness', async () => {
    await request(ctx.app).get('/health/live').expect(200, { status: 'ok' });
    const ready = await request(ctx.app).get('/health/ready').expect(200);
    expect(ready.body.checks).toEqual({ database: true, redis: true });
  });

  it('returns the standard error shape for unknown routes, with a request id', async () => {
    const res = await request(ctx.app).get('/v1/nope').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.headers['x-request-id']).toBe(res.body.error.requestId);
  });

  it('keeps a valid incoming request id', async () => {
    const res = await request(ctx.app).get('/health/live').set('x-request-id', 'lb-12345678');
    expect(res.headers['x-request-id']).toBe('lb-12345678');
  });

  it('answers malformed JSON with 400', async () => {
    const res = await request(ctx.app)
      .post('/v1/auth/email/request-code')
      .set('Content-Type', 'application/json')
      .send('{"email":')
      .expect(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('sets security headers', async () => {
    const res = await request(ctx.app).get('/health/live');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
