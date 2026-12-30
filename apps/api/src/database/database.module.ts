import { fileURLToPath } from 'node:url';
import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import type { Env } from '../config/env.js';
import * as schema from './schema.js';

/** Provider token; prefer `@InjectDb()`. Exported for tests that need `app.get(DB)`. */
export const DB = Symbol('DB');
export type Database = PostgresJsDatabase<typeof schema> & { $client: postgres.Sql };
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Inject the Drizzle client: `constructor(@InjectDb() private readonly db: Database)`. */
export const InjectDb = () => Inject(DB);

const MIGRATIONS = fileURLToPath(new URL('../../drizzle', import.meta.url));

@Global()
@Module({
  providers: [
    {
      provide: DB,
      inject: [ConfigService],
      // Migrated before anything else can ask for the database.
      useFactory: async (config: ConfigService<Env, true>): Promise<Database> => {
        const client = postgres(config.get('DATABASE_URL', { infer: true }), {
          max: 10,
          onnotice: () => undefined,
        });
        const db = drizzle({ client, schema });
        await migrate(db, { migrationsFolder: MIGRATIONS });
        return db;
      },
    },
  ],
  exports: [DB],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@InjectDb() private readonly db: Database) {}

  async onApplicationShutdown() {
    await this.db.$client.end({ timeout: 5 });
  }
}
