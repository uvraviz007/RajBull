import { PrismaClient } from '@prisma/client';
import type { Pool } from 'pg';
import { createDatabaseAdapter } from '../config/database.js';
import { env } from '../config/env.js';

interface GlobalPrismaState {
  prisma?: PrismaClient;
  pool?: Pool;
}

const globalForPrisma = globalThis as unknown as GlobalPrismaState;

function createPrismaInstance(): { client: PrismaClient; pool: Pool } {
  if (!env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not configured.');
  }

  const { pool, adapter } = createDatabaseAdapter(env.DATABASE_URL);
  const client = new PrismaClient({
    adapter,
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

  return { client, pool };
}

/**
 * Lazily retrieves the shared PrismaClient singleton, avoiding unnecessary
 * database connections when DATABASE_URL is not yet configured.
 */
export function getPrismaClient(): PrismaClient {
  if (globalForPrisma.prisma) {
    return globalForPrisma.prisma;
  }

  const { client, pool } = createPrismaInstance();

  if (env.NODE_ENV !== 'production') {
    globalForPrisma.prisma = client;
    globalForPrisma.pool = pool;
  }

  return client;
}

/**
 * Verifies PostgreSQL connectivity using a lightweight parameterized query.
 * Never returns raw connection strings or internal driver error details.
 */
export async function checkDatabaseReadiness(): Promise<{
  connected: boolean;
  configured: boolean;
}> {
  if (!env.DATABASE_URL) {
    return { connected: false, configured: false };
  }

  try {
    const client = getPrismaClient();
    await client.$queryRaw`SELECT 1`;
    return { connected: true, configured: true };
  } catch {
    return { connected: false, configured: true };
  }
}

/**
 * Gracefully closes the Prisma client and underlying PostgreSQL pool.
 */
export async function disconnectPrisma(): Promise<void> {
  if (globalForPrisma.prisma) {
    await globalForPrisma.prisma.$disconnect();
    globalForPrisma.prisma = undefined;
  }
  if (globalForPrisma.pool) {
    await globalForPrisma.pool.end();
    globalForPrisma.pool = undefined;
  }
}
