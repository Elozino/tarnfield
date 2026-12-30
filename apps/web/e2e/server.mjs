import postgres from 'postgres';

/** The built app with an empty database and a fixed script in place of Claude. */
const ADMIN = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5433/postgres';
const NAME = 'tarnfield_screens';

const admin = postgres(ADMIN, { onnotice: () => undefined });
await admin.unsafe(`drop database if exists ${NAME} with (force)`);
await admin.unsafe(`create database ${NAME}`);
await admin.end();

const url = new URL(ADMIN);
url.pathname = `/${NAME}`;
Object.assign(process.env, {
  NODE_ENV: 'development',
  AGENT_MODE: 'scripted',
  DATABASE_URL: url.href,
  SESSION_SECRET: 's'.repeat(32),
});
await import('../../api/dist/main.js');
