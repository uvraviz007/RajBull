import 'dotenv/config';

function assertIsolatedTestDatabaseUrl(): string {
  const testUrl = process.env.TEST_DATABASE_URL?.trim();
  if (!testUrl) {
    throw new Error(
      'TEST_DATABASE_URL must be configured before starting the isolated webhook test server.',
    );
  }
  const parsed = new URL(testUrl);
  if (parsed.pathname !== '/rajbull_vps_test') {
    throw new Error(
      `Safety guard blocked startup: TEST_DATABASE_URL must target /rajbull_vps_test, got "${parsed.pathname}".`,
    );
  }
  return testUrl;
}

async function main(): Promise<void> {
  const testDbUrl = assertIsolatedTestDatabaseUrl();

  if (!process.env.RAZORPAY_WEBHOOK_SECRET?.trim()) {
    throw new Error(
      'RAZORPAY_WEBHOOK_SECRET must be set in backend/.env to verify signed test webhooks.',
    );
  }

  // Enforce isolated test-server runtime BEFORE importing env.ts, prisma.ts, or app.ts.
  process.env.NODE_ENV = 'test';
  process.env.PORT = '5002';
  process.env.DATABASE_URL = testDbUrl;
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;

  const { default: app } = await import('../app.js');
  const { disconnectPrisma, getPrismaClient } = await import('../lib/prisma.js');

  const prisma = getPrismaClient();
  const dbRows = await prisma.$queryRaw<Array<{ db: string }>>`
    SELECT current_database() AS db
  `;
  const activeDb = dbRows[0]?.db;
  if (activeDb !== 'rajbull_vps_test') {
    await disconnectPrisma();
    throw new Error(
      `Safety guard aborted: connected database is "${activeDb}", expected "rajbull_vps_test".`,
    );
  }

  const server = app.listen(5002, '127.0.0.1', () => {
    console.log(
      'RAJBULL VPS isolated webhook test server listening on http://127.0.0.1:5002 (DB: rajbull_vps_test)',
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`Webhook test server received ${signal}. Shutting down...`);
    server.close(async () => {
      try {
        await disconnectPrisma();
      } finally {
        process.exit(0);
      }
    });
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

void main().catch((error: unknown) => {
  console.error(
    'Failed to start isolated webhook test server:',
    error instanceof Error ? error.message : 'Unknown error',
  );
  process.exit(1);
});
