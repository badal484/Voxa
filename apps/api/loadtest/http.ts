/**
 * HTTP load test for what the app calls on every launch (Today, plan, inbox, offer...).
 * Needs learners from `loadtest:users`. Never point it at production without warning the team.
 *
 *   pnpm --filter @voxa/api loadtest -- --url http://localhost:4000 --users loadtest-users.json
 *
 * Exits non-zero when the thresholds below are missed, so it can gate a release.
 */
import autocannon from 'autocannon';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  // pnpm forwards the `--` separator itself; drop it so the flags after it are read.
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    url: { type: 'string', default: 'http://localhost:4000' },
    users: { type: 'string', default: 'loadtest-users.json' },
    connections: { type: 'string', default: '50' },
    duration: { type: 'string', default: '30' },
    /** Latency budgets in ms (see docs/LOAD_TESTING.md). */
    p99: { type: 'string', default: '500' },
    p97: { type: 'string', default: '300' },
  },
});

const learners = JSON.parse(readFileSync(values.users, 'utf8')) as Array<{ accessToken: string }>;
if (learners.length === 0) throw new Error('No learners in the users file');

/** The launch burst: what the Today, Profile and inbox screens load. */
export const LAUNCH_PATHS = [
  '/v1/me',
  '/v1/plan/today',
  '/v1/billing',
  '/v1/notifications/inbox',
  '/v1/offers/active?platform=android',
  '/v1/progress',
  '/v1/notebook',
] as const;

let next = 0;
const instance = autocannon(
  {
    url: values.url,
    connections: Number(values.connections),
    duration: Number(values.duration),
    // Each connection acts as one learner opening the app, over and over.
    requests: LAUNCH_PATHS.map((path, i) => ({
      method: 'GET' as const,
      path,
      // The first request of each round picks a learner for this connection; the rest reuse it.
      setupRequest: (req: autocannon.Request, context: object): autocannon.Request => {
        const ctx = context as { token?: string };
        if (i === 0 || !ctx.token) ctx.token = learners[next++ % learners.length]!.accessToken;
        return { ...req, headers: { ...req.headers, authorization: `Bearer ${ctx.token}` } };
      },
    })),
  },
  (err, result) => {
    if (err) throw err;
    const p97 = result.latency.p97_5;
    const p99 = result.latency.p99;
    const total = result.requests.total;
    const failed = result.non2xx + result.errors;
    const errorRate = total ? failed / total : 1;
    const checks = [
      {
        name: `p97.5 latency ≤ ${values.p97} ms`,
        ok: p97 <= Number(values.p97),
        value: `${p97} ms`,
      },
      { name: `p99 latency ≤ ${values.p99} ms`, ok: p99 <= Number(values.p99), value: `${p99} ms` },
      {
        name: 'errors < 1%',
        ok: errorRate < 0.01,
        value: `${(errorRate * 100).toFixed(2)}% (${failed}/${total})`,
      },
    ];
    console.log(
      `\n${result.requests.average} req/s on average over ${result.duration}s, ${values.connections} connections`,
    );
    for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}: ${c.value}`);
    process.exitCode = checks.every((c) => c.ok) ? 0 : 1;
  },
);
autocannon.track(instance, {
  renderProgressBar: false,
  renderResultsTable: true,
  renderLatencyTable: false,
});
