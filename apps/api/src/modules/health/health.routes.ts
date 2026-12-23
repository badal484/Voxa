import { sql } from 'drizzle-orm';
import { Router } from 'express';
import type { Deps } from '../../container.js';

export function healthRoutes(deps: Deps): Router {
  const r = Router();

  // Liveness: the process is up. Never touches dependencies.
  r.get('/live', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Readiness: safe to receive traffic.
  r.get('/ready', async (_req, res) => {
    const timeout = <T>(p: Promise<T>) =>
      Promise.race([
        p,
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 2_000)),
      ]);
    const [db, redis] = await Promise.allSettled([
      timeout(deps.db.execute(sql`select 1`)),
      timeout(deps.redis.ping()),
    ]);
    const checks = { database: db.status === 'fulfilled', redis: redis.status === 'fulfilled' };
    const ok = checks.database && checks.redis;
    res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'degraded', checks });
  });

  return r;
}
