import { AggregationInterval } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  bytesToMebibytesInt,
  computeAllowanceBytesFromGB,
  computeBandwidthUsagePercent,
  computeCumulativeNetworkDeltas,
  computeUsagePercent,
  resolutionToAggregationInterval,
  resolveMetricQueryWindow,
  serializeBigInt,
  truncateToBucketStart,
} from '../src/services/monitoring/monitoringCalculations.js';
import { getProviderMonitoringAdapter } from '../src/services/monitoring/monitoringProvider.interface.js';
import { AppError } from '../src/utils/AppError.js';
import { ingestMetricsBodySchema } from '../src/validators/monitoring.validator.js';

describe('Phase 10 Monitoring Calculations & Validation Unit Tests', () => {
  it('computes utilization percentages accurately and returns null for missing or zero totals', () => {
    expect(computeUsagePercent(0n, 0n)).toBeNull();
    expect(computeUsagePercent(1024n, null)).toBeNull();
    expect(computeUsagePercent(2_147_483_648n, 4_294_967_296n)).toBe(50);
    expect(computeUsagePercent(3_400_000_000n, 4_000_000_000n)).toBe(85);
    expect(computeBandwidthUsagePercent(850_000_000_000n, 1_000_000_000_000n)).toBe(85);
    expect(computeBandwidthUsagePercent(1_250_000_000_000n, 1_000_000_000_000n)).toBe(125);
    expect(computeAllowanceBytesFromGB(1000)).toBe(1_000_000_000_000n);
    expect(computeAllowanceBytesFromGB(null)).toBeNull();
    expect(bytesToMebibytesInt(4_294_967_296n)).toBe(4096);
    expect(serializeBigInt(9_007_199_254_740_995n)).toBe('9007199254740995');
    expect(serializeBigInt(null)).toBeNull();
  });

  it('calculates cumulative network deltas across first sample, increment, reboot, and counter shrink', () => {
    const first = computeCumulativeNetworkDeltas({
      currentRx: 10_000n,
      currentTx: 5_000n,
      currentBootId: 'boot-1',
      previousSample: null,
    });
    expect(first).toEqual({
      rxDelta: 0n,
      txDelta: 0n,
      rebootDetected: false,
      counterResetDetected: false,
    });

    const normal = computeCumulativeNetworkDeltas({
      currentRx: 15_500n,
      currentTx: 9_250n,
      currentBootId: 'boot-1',
      previousSample: { rx: 10_000n, tx: 5_000n, bootId: 'boot-1' },
    });
    expect(normal).toEqual({
      rxDelta: 5_500n,
      txDelta: 4_250n,
      rebootDetected: false,
      counterResetDetected: false,
    });

    const rebooted = computeCumulativeNetworkDeltas({
      currentRx: 1_200n,
      currentTx: 600n,
      currentBootId: 'boot-2',
      previousSample: { rx: 95_000n, tx: 40_000n, bootId: 'boot-1' },
    });
    expect(rebooted).toEqual({
      rxDelta: 1_200n,
      txDelta: 600n,
      rebootDetected: true,
      counterResetDetected: false,
    });

    const shrinkWithoutReboot = computeCumulativeNetworkDeltas({
      currentRx: 500n,
      currentTx: 45_000n,
      currentBootId: 'boot-2',
      previousSample: { rx: 50_000n, tx: 40_000n, bootId: 'boot-2' },
    });
    expect(shrinkWithoutReboot).toEqual({
      rxDelta: 0n,
      txDelta: 5_000n,
      rebootDetected: false,
      counterResetDetected: true,
    });
  });

  it('rejects malformed, out-of-range, oversized, or strict-mode violating telemetry payloads', () => {
    const base = {
      reportId: 'rep-0001',
      observedAt: '2026-12-01T10:00:00Z',
      cpuUsagePercent: 25.5,
      memoryUsedBytes: 1_000_000,
      memoryTotalBytes: 4_000_000,
      diskUsedBytes: 10_000_000,
      diskTotalBytes: 80_000_000,
      networkRxBytes: '9007199254740999',
      networkTxBytes: 123456,
    };

    const valid = ingestMetricsBodySchema.parse(base);
    expect(valid.networkRxBytes).toBe(9_007_199_254_740_999n);

    expect(() =>
      ingestMetricsBodySchema.parse({ ...base, cpuUsagePercent: 101 }),
    ).toThrow();
    expect(() =>
      ingestMetricsBodySchema.parse({ ...base, memoryUsedBytes: 5_000_000 }),
    ).toThrow();
    expect(() =>
      ingestMetricsBodySchema.parse({ ...base, diskUsedBytes: 90_000_000 }),
    ).toThrow();
    expect(() =>
      ingestMetricsBodySchema.parse({ ...base, networkRxBytes: -10 }),
    ).toThrow();
    expect(() =>
      ingestMetricsBodySchema.parse({ ...base, serverId: '00000000-0000-0000-0000-000000000000' }),
    ).toThrow();
  });

  it('resolves metric history windows, bucket truncation, and span boundaries safely', () => {
    const now = new Date('2026-12-02T12:34:56.000Z');
    expect(resolveMetricQueryWindow({ range: '1h', now }).resolution).toBe('raw');
    expect(resolveMetricQueryWindow({ range: '24h', now }).resolution).toBe('5m');
    expect(resolveMetricQueryWindow({ range: '7d', now }).resolution).toBe('1h');
    expect(resolveMetricQueryWindow({ range: '90d', now }).resolution).toBe('1d');

    expect(resolutionToAggregationInterval('5m')).toBe(AggregationInterval.FIVE_MINUTES);
    expect(resolutionToAggregationInterval('1h')).toBe(AggregationInterval.ONE_HOUR);
    expect(resolutionToAggregationInterval('1d')).toBe(AggregationInterval.ONE_DAY);

    expect(
      truncateToBucketStart(new Date('2026-12-02T12:37:22.400Z'), AggregationInterval.FIVE_MINUTES).toISOString(),
    ).toBe('2026-12-02T12:35:00.000Z');
    expect(
      truncateToBucketStart(new Date('2026-12-02T12:37:22.400Z'), AggregationInterval.ONE_HOUR).toISOString(),
    ).toBe('2026-12-02T12:00:00.000Z');
    expect(
      truncateToBucketStart(new Date('2026-12-02T12:37:22.400Z'), AggregationInterval.ONE_DAY).toISOString(),
    ).toBe('2026-12-02T00:00:00.000Z');

    expect(() =>
      resolveMetricQueryWindow({
        startDate: '2026-11-01',
        endDate: '2026-11-20',
        resolution: 'raw',
      }),
    ).toThrow(AppError);

    expect(() =>
      resolveMetricQueryWindow({
        startDate: '2026-12-02',
        endDate: '2026-12-01',
      }),
    ).toThrow(AppError);
  });

  it('keeps provider monitoring adapter unconfigured rather than fabricating telemetry', async () => {
    const adapter = getProviderMonitoringAdapter('CLOUD_IAAS');
    expect(adapter.capabilityStatus).toBe('NOT_SUPPORTED');
    const result = await adapter.fetchServerTelemetry({
      providerId: 'prov-1',
      providerName: 'Test Cloud',
      providerServerId: 'ext-1',
    });
    expect(result.status).toBe('NOT_SUPPORTED');
  });
});
