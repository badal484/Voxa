/**
 * Creates the first admin (or another one) from the command line:
 *   pnpm --filter @voxa/api admin:create -- --email you@company.com --name "Your Name" [--role super_admin]
 * They sign in at the admin panel with an emailed code, then set up an authenticator app.
 */
import { adminRoleSchema } from '@voxa/shared';
import { parseArgs } from 'node:util';
import { sql } from 'drizzle-orm';
import { createDatabase } from '../db/client.js';
import { adminAuditLog, adminUsers } from '../db/schema.js';
import { newId } from '../lib/ids.js';

const { values } = parseArgs({
  // pnpm forwards the `--` separator itself; drop it so the flags after it are read.
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    email: { type: 'string' },
    name: { type: 'string' },
    role: { type: 'string', default: 'super_admin' },
  },
});
const email = values.email?.trim().toLowerCase();
const name = values.name?.trim();
const role = adminRoleSchema.safeParse(values.role);
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name || !role.success) {
  process.stderr.write(
    'Usage: admin:create -- --email you@company.com --name "Your Name" [--role super_admin]\n',
  );
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');

const database = createDatabase(url, 1);
try {
  const [existing] = await database.db
    .select({ id: adminUsers.id })
    .from(adminUsers)
    .where(sql`lower(${adminUsers.email}) = ${email}`);
  if (existing) {
    process.stderr.write(`An admin with ${email} already exists.\n`);
    process.exitCode = 1;
  } else {
    const id = newId();
    await database.db.insert(adminUsers).values({ id, email, name, role: role.data });
    await database.db.insert(adminAuditLog).values({
      id: newId(),
      action: 'admin.create',
      targetType: 'admin',
      targetId: id,
      after: { email, role: role.data, via: 'cli' },
    });
    process.stdout.write(
      `Created ${role.data} ${email}. Sign in at the admin panel to set up an authenticator.\n`,
    );
  }
} finally {
  await database.close();
}
