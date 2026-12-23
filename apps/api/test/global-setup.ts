import pg from 'pg';
import { runMigrations } from '../src/db/migrate.js';

/** Fresh schema for every test run, built from the real migrations. */
export default async function setup(): Promise<void> {
  const url = process.env.DATABASE_URL_TEST ?? 'postgres://voxa:voxa@localhost:5432/voxa_test';
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query(
    'DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;',
  );
  await client.end();
  await runMigrations(url);
}
