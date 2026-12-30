import postgres from 'postgres';

/** Gives the tests an empty database and their settings, before the app's modules are loaded. */
const ADMIN = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5433/postgres';
const NAME = 'tarnfield_e2e';

const admin = postgres(ADMIN, { onnotice: () => undefined });
await admin.unsafe(`drop database if exists ${NAME} with (force)`);
await admin.unsafe(`create database ${NAME}`);
await admin.end();

const url = new URL(ADMIN);
url.pathname = `/${NAME}`;
Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: url.href,
  SESSION_SECRET: 's'.repeat(32),
  DEMO_PASSWORD: 'test-password-1',
  WORKER: 'false',
});
