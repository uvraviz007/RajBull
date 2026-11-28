import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { env } from './env.js';

export interface DatabasePoolConfig {
  pool: Pool;
  adapter: PrismaPg;
}

/**
 * Builds a PostgreSQL connection pool and Prisma 7 PG adapter from an explicit
 * connection string, keeping credentials isolated and never logged.
 */
export function createDatabaseAdapter(connectionString: string): DatabasePoolConfig {
  const pool = new Pool({
    connectionString,
    max: env.NODE_ENV === 'production' ? 20 : 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  const adapter = new PrismaPg(pool);
  return { pool, adapter };
}
