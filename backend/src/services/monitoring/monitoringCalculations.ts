import { AggregationInterval, MonitoringHealthState, MonitoringStatus } from '@prisma/client';
import { AppError } from '../../utils/AppError.js';
import { parseRangeBoundary } from '../../utils/adminQuery.js';

/**
 * Bandwidth allowances are billed and measured using SI decimal Gigabytes:
 * 1 GB = 1,000,000,000 bytes.
 */
export const BYTES_PER_DECIMAL_GB = 1_000_000_000n;

/**
 * Legacy ServerMetric.ramUsedMB uses binary MiB (1,048,576 bytes).
 */
export const BYTES_PER_MEBIBYTE = 1_048_576n;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const FIVE_MINUTES_MS = 5 * 60 * 1000;

export function serializeBigInt(value: bigint | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return value.toString();
}

export function computeUsagePercent(used: bigint, total: bigint | null | undefined): number | null {
  if (total === null || total === undefined || total <= 0n || used < 0n) {
    return null;
  }
  const scaled = Number((used * 10000n) / total) / 100;
  return Math.max(0, Math.min(100, Number(scaled.toFixed(2))));
}

export function computeBandwidthUsagePercent(
  totalBytes: bigint,
  allowanceBytes: bigint | null | undefined,
): number | null {
  if (allowanceBytes === null || allowanceBytes === undefined || allowanceBytes <= 0n || totalBytes < 0n) {
    return null;
  }
  const scaled = Number((totalBytes * 10000n) / allowanceBytes) / 100;
  return Math.max(0, Number(scaled.toFixed(2)));
}

export function computeAllowanceBytesFromGB(bandwidthLimitGB: number | null | undefined): bigint | null {
  if (bandwidthLimitGB === null || bandwidthLimitGB === undefined || bandwidthLimitGB <= 0) {
    return null;
  }
  return BigInt(bandwidthLimitGB) * BYTES_PER_DECIMAL_GB;
}

export function bytesToMebibytesInt(bytes: bigint): number {
  if (bytes <= 0n) {
    return 0;
  }
  const mib = bytes / BYTES_PER_MEBIBYTE;
  if (mib > BigInt(2_147_483_647)) {
    return 2_147_483_647;
  }
  return Number(mib);
}

export interface NetworkCounterSample {
  rx: bigint;
  tx: bigint;
  bootId?: string | null;
}

export interface NetworkDeltaResult {
  rxDelta: bigint;
  txDelta: bigint;
  rebootDetected: boolean;
  counterResetDetected: boolean;
}

/**
 * Computes non-negative incremental network deltas from cumulative interface counters:
 * - First report sets delta = 0n (baseline establishment without historical fabrication).
 * - Reboot (`bootId` changed across two reports) treats current counter as post-boot delta.
 * - Normal increase uses `current - previous`.
 * - Counter shrink/wrap without a `bootId` change returns 0n and flags `counterResetDetected`.
 */
export function computeCumulativeNetworkDeltas(params: {
  currentRx: bigint;
  currentTx: bigint;
  currentBootId?: string | null;
  previousSample?: NetworkCounterSample | null;
}): NetworkDeltaResult {
  const { currentRx, currentTx, currentBootId, previousSample } = params;

  if (!previousSample) {
    return {
      rxDelta: 0n,
      txDelta: 0n,
      rebootDetected: false,
      counterResetDetected: false,
    };
  }

  const hasBootIdChange =
    Boolean(currentBootId) &&
    Boolean(previousSample.bootId) &&
    currentBootId !== previousSample.bootId;

  if (hasBootIdChange) {
    return {
      rxDelta: currentRx >= 0n ? currentRx : 0n,
      txDelta: currentTx >= 0n ? currentTx : 0n,
      rebootDetected: true,
      counterResetDetected: false,
    };
  }

  const rxReset = currentRx < previousSample.rx;
  const txReset = currentTx < previousSample.tx;

  return {
    rxDelta: rxReset ? 0n : currentRx - previousSample.rx,
    txDelta: txReset ? 0n : currentTx - previousSample.tx,
    rebootDetected: false,
    counterResetDetected: rxReset || txReset,
  };
}

/**
 * Maps Phase 10 granular health states onto the legacy 3-state Server.monitoringStatus
 * enum so existing Phase 7/9 summaries and APIs remain backward-compatible.
 */
export function mapHealthStateToLegacyStatus(state: MonitoringHealthState): MonitoringStatus {
  switch (state) {
    case MonitoringHealthState.NOT_CONFIGURED:
      return MonitoringStatus.NOT_CONFIGURED;
    case MonitoringHealthState.WAITING_FOR_FIRST_REPORT:
    case MonitoringHealthState.HEALTHY:
    case MonitoringHealthState.STALE:
      return MonitoringStatus.ACTIVE;
    case MonitoringHealthState.UNREACHABLE:
    case MonitoringHealthState.DISABLED:
    case MonitoringHealthState.ERROR:
      return MonitoringStatus.UNAVAILABLE;
  }
}

export function truncateToBucketStart(date: Date, interval: AggregationInterval): Date {
  const ms = date.getTime();
  switch (interval) {
    case AggregationInterval.FIVE_MINUTES:
      return new Date(Math.floor(ms / FIVE_MINUTES_MS) * FIVE_MINUTES_MS);
    case AggregationInterval.ONE_HOUR:
      return new Date(Math.floor(ms / HOUR_MS) * HOUR_MS);
    case AggregationInterval.ONE_DAY: {
      const utc = new Date(ms);
      utc.setUTCHours(0, 0, 0, 0);
      return utc;
    }
  }
}

export type MetricResolution = 'raw' | '5m' | '1h' | '1d';

const RANGE_TO_MS: Record<'1h' | '6h' | '24h' | '7d' | '30d' | '90d', number> = {
  '1h': HOUR_MS,
  '6h': 6 * HOUR_MS,
  '24h': DAY_MS,
  '7d': 7 * DAY_MS,
  '30d': 30 * DAY_MS,
  '90d': 90 * DAY_MS,
};

const MAX_SPAN_DAYS_BY_RESOLUTION: Record<MetricResolution, number> = {
  raw: 7,
  '5m': 30,
  '1h': 180,
  '1d': 730,
};

export function resolveMetricQueryWindow(params: {
  range?: '1h' | '6h' | '24h' | '7d' | '30d' | '90d';
  resolution?: MetricResolution;
  startDate?: string;
  endDate?: string;
  now?: Date;
}): {
  start: Date;
  end: Date;
  resolution: MetricResolution;
} {
  const now = params.now ?? new Date();
  let start: Date;
  let end: Date;

  if (params.startDate || params.endDate) {
    end = params.endDate ? parseRangeBoundary(params.endDate, 'end') : now;
    const defaultWindowMs = RANGE_TO_MS[params.range ?? '24h'];
    start = params.startDate
      ? parseRangeBoundary(params.startDate, 'start')
      : new Date(end.getTime() - defaultWindowMs);
  } else {
    const windowMs = RANGE_TO_MS[params.range ?? '24h'];
    end = now;
    start = new Date(now.getTime() - windowMs);
  }

  if (start > end) {
    throw new AppError('startDate must be earlier than or equal to endDate', 400, 'INVALID_DATE_RANGE');
  }

  const spanMs = end.getTime() - start.getTime();
  let resolution: MetricResolution = params.resolution ?? 'raw';

  if (!params.resolution) {
    if (spanMs <= 6 * HOUR_MS) {
      resolution = 'raw';
    } else if (spanMs <= 2 * DAY_MS) {
      resolution = '5m';
    } else if (spanMs <= 30 * DAY_MS) {
      resolution = '1h';
    } else {
      resolution = '1d';
    }
  }

  const maxDays = MAX_SPAN_DAYS_BY_RESOLUTION[resolution];
  if (spanMs > maxDays * DAY_MS) {
    throw new AppError(
      `Date range for ${resolution} resolution must not exceed ${maxDays} days`,
      400,
      'DATE_RANGE_TOO_LARGE',
    );
  }

  return { start, end, resolution };
}

export function resolutionToAggregationInterval(
  resolution: Exclude<MetricResolution, 'raw'>,
): AggregationInterval {
  switch (resolution) {
    case '5m':
      return AggregationInterval.FIVE_MINUTES;
    case '1h':
      return AggregationInterval.ONE_HOUR;
    case '1d':
      return AggregationInterval.ONE_DAY;
  }
}

export function roundPercent(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) {
    return null;
  }
  return Number(value.toFixed(2));
}
