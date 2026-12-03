import { randomUUID } from 'node:crypto';
import 'dotenv/config';

function parseArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

function assertLocalMonitoringUrl(rawUrl: string): URL {
  const url = new URL(rawUrl);
  if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') {
    throw new Error(
      `Safety guard: synthetic telemetry generator can only target localhost/127.0.0.1 (got "${url.hostname}").`,
    );
  }
  if (url.pathname !== '/api/monitoring/metrics') {
    throw new Error(
      `Safety guard: endpoint path must be /api/monitoring/metrics (got "${url.pathname}").`,
    );
  }
  return url;
}

async function main(): Promise<void> {
  const targetUrl = parseArg('--url') ?? 'http://127.0.0.1:5004/api/monitoring/metrics';
  const url = assertLocalMonitoringUrl(targetUrl);

  const token = parseArg('--token') ?? process.env.MONITORING_TOKEN;
  if (!token) {
    throw new Error(
      'Monitoring token is required via --token <credentialIdentifier.secret> or MONITORING_TOKEN env var.',
    );
  }

  const cpu = Number(parseArg('--cpu') ?? '34.5');
  const memUsed = Number(parseArg('--mem-used') ?? '1610612736'); // 1.5 GiB
  const memTotal = Number(parseArg('--mem-total') ?? '4294967296'); // 4 GiB
  const diskUsed = Number(parseArg('--disk-used') ?? '21474836480'); // 20 GiB
  const diskTotal = Number(parseArg('--disk-total') ?? '85899345920'); // 80 GiB
  const rxBytes = Number(parseArg('--rx') ?? '104857600');
  const txBytes = Number(parseArg('--tx') ?? '52428800');
  const bootId = parseArg('--boot-id') ?? 'boot-synthetic-01';
  const uptimeSeconds = Number(parseArg('--uptime') ?? '3600');
  const reportId = parseArg('--report-id') ?? `synth-${randomUUID()}`;
  const observedAt = parseArg('--observed-at') ?? new Date().toISOString();

  const body = {
    reportId,
    observedAt,
    bootId,
    cpuUsagePercent: cpu,
    memoryUsedBytes: memUsed,
    memoryTotalBytes: memTotal,
    diskUsedBytes: diskUsed,
    diskTotalBytes: diskTotal,
    networkRxBytes: rxBytes,
    networkTxBytes: txBytes,
    uptimeSeconds,
    loadAverage1m: 0.42,
    loadAverage5m: 0.38,
    loadAverage15m: 0.35,
  };

  const response = await fetch(url.toString(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const payload = await response.json();
  console.log(
    JSON.stringify(
      {
        httpStatus: response.status,
        targetUrl: url.toString(),
        reportId,
        observedAt,
        response: payload,
      },
      null,
      2,
    ),
  );

  if (!response.ok) {
    process.exitCode = 1;
  }
}

void main().catch((error: unknown) => {
  console.error(
    'Synthetic telemetry send failed:',
    error instanceof Error ? error.message : 'Unknown error',
  );
  process.exit(1);
});
