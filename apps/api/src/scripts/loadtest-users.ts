/**
 * Creates learners for a load test and writes their access tokens to a file for k6:
 *   pnpm --filter @voxa/api loadtest:users -- --count 200 --out ../../infra/load/users.json
 * Uses addresses on the reserved .invalid domain, so no email can ever be sent to them.
 * Refuses to run in production. Remove them afterwards with --cleanup.
 */
import { parseArgs } from 'node:util';
import { writeFileSync } from 'node:fs';
import { like } from 'drizzle-orm';
import { loadEnv } from '../config/env.js';
import { createDatabase } from '../db/client.js';
import { authIdentities, learnerProfiles, refreshTokens, users } from '../db/schema.js';
import { opaqueToken, sha256 } from '../lib/crypto.js';
import { newId } from '../lib/ids.js';
import { AccessTokens } from '../modules/auth/tokens.js';

const DOMAIN = 'loadtest.voxa.invalid';
const { values } = parseArgs({
  // pnpm forwards the `--` separator itself; drop it so the flags after it are read.
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    count: { type: 'string', default: '100' },
    out: { type: 'string', default: 'loadtest-users.json' },
    cleanup: { type: 'boolean', default: false },
  },
});

const env = loadEnv();
if (env.NODE_ENV === 'production') {
  process.stderr.write('Refusing to create load-test users in production.\n');
  process.exit(1);
}
const database = createDatabase(env.DATABASE_URL, 2);
const { db } = database;

if (values.cleanup) {
  const gone = await db
    .delete(users)
    .where(like(users.email, `%@${DOMAIN}`))
    .returning({ id: users.id });
  process.stdout.write(`Removed ${gone.length} load-test users.\n`);
} else {
  const count = Math.max(1, Math.min(5000, Number(values.count) || 100));
  const tokens = new AccessTokens(env);
  const now = new Date();
  const out: Array<{ userId: string; accessToken: string }> = [];
  for (let i = 0; i < count; i++) {
    const id = newId();
    const email = `learner-${id}@${DOMAIN}`;
    const familyId = newId();
    await db.transaction(async (tx) => {
      await tx.insert(users).values({ id, email });
      await tx
        .insert(authIdentities)
        .values({ id: newId(), userId: id, provider: 'email', subject: email });
      await tx.insert(learnerProfiles).values({
        userId: id,
        displayName: `Learner ${i + 1}`,
        nativeLanguage: 'hi',
        goal: 'job_interview',
        dailyMinutes: 15,
        onboardingCompletedAt: now,
      });
      await tx.insert(refreshTokens).values({
        id: newId(),
        userId: id,
        familyId,
        tokenHash: sha256(opaqueToken()),
        expiresAt: new Date(now.getTime() + 86_400_000),
        createdAt: now,
      });
    });
    const access = await tokens.sign({ userId: id, familyId }, now);
    out.push({ userId: id, accessToken: access.token });
  }
  writeFileSync(values.out, JSON.stringify(out));
  process.stdout.write(
    `Created ${count} learners; tokens in ${values.out} (valid ${env.ACCESS_TOKEN_TTL_SECONDS / 60} min).\n`,
  );
}
await database.close();
