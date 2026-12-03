import app from './app.js';
import { env } from './config/env.js';
import { disconnectPrisma } from './lib/prisma.js';
import {
  startMonitoringBackgroundScheduler,
  stopMonitoringBackgroundScheduler,
} from './services/monitoring/monitoringJobs.service.js';

const server = app.listen(env.PORT, () => {
  console.log(`RAJBULL VPS backend listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  startMonitoringBackgroundScheduler();
});

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}. Shutting down gracefully...`);
  stopMonitoringBackgroundScheduler();
  server.close(async () => {
    try {
      await disconnectPrisma();
    } finally {
      process.exit(0);
    }
  });
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
