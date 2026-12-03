# Phase 10: VPS Analytics, Infrastructure Monitoring & Alert Management Backend

## 1. Architecture Summary

Phase 10 delivers a genuine, truthful, PostgreSQL-backed VPS monitoring, telemetry ingestion, roll-up aggregation, bandwidth usage tracking, and alert evaluation subsystem without requiring external time-series databases (Prometheus/InfluxDB/TimescaleDB) or SSH/agent-push remote installation.

- **Data Source Philosophy (`MonitoringSource`):**
  - Primary model: `LIGHTWEIGHT_AGENT` pushed over authenticated HTTPS (`POST /api/monitoring/metrics`) using server-scoped tokens (`<credentialIdentifier>.<secret>`).
  - Unconfigured VPS servers remain explicitly in `MonitoringHealthState.NOT_CONFIGURED` (`Server.monitoringStatus = NOT_CONFIGURED`) and return `null` latest telemetry and `[]` historical arrays — never fabricated data.
  - Upstream infrastructure provider integration (`monitoringProvider.interface.ts`) is cleanly abstracted via `ProviderMonitoringAdapter` (`UnsupportedProviderMonitoringAdapter`), returning explicit `NOT_SUPPORTED` until official upstream APIs and credentials exist.

## 2. Schema & Migration (`20261203090000_phase10_monitoring`)

- `monitoring_configurations`: Per-server configuration (`reportingIntervalSeconds`, `staleThresholdSeconds`, `unreachableThresholdSeconds`, `bandwidthLimitBytes`, `monitoringState`, `latestObservedAt`, `latestBootId`, consecutive breach counters).
- `monitoring_credentials`: Scoped agent tokens hashed via HMAC-SHA-256 (`MONITORING_TOKEN_HMAC_SECRET`). Partial unique index guarantees at most **1 active non-revoked credential per server**.
- `server_metrics` (extended non-destructively): Stores raw samples (`cpuUsagePercent`, `memoryUsedBytes`/`TotalBytes`/`ramUsedMB`, `diskUsedBytes`/`TotalBytes`, cumulative `networkReceivedBytes`/`TransmittedBytes`, computed `networkRxDeltaBytes`/`TxDeltaBytes`, `bootId`, `uptimeSeconds`, `reportId` unique per server with `requestHash`).
- `server_metric_aggregates`: Cascading weighted rollups (`FIVE_MINUTES`, `ONE_HOUR`, `ONE_DAY`) computed idempotently (`ON CONFLICT DO UPDATE`).
- `server_monitoring_alerts`: Open/acknowledged/resolved alert tracking with partial unique index preventing duplicate unresolved alerts per `(serverId, alertType)`.
- `bandwidth_usages`: Subscription billing-cycle usage accumulator (`rxBytes`, `txBytes`, `totalBytes`, `allowanceBytes`).
- `background_job_leases`: PostgreSQL cluster-safe job coordination table preventing concurrent background workers from duplicating sweeps or aggregation.

## 3. Units, Deltas & Lifecycle Policies

- **Decimal GB vs Binary GiB:**
  - Network bandwidth allowances and usage quotas follow SI decimal Gigabytes: **`1 GB = 1,000,000,000 bytes`** (`10^9`).
  - Legacy `ServerMetric.ramUsedMB` preserves binary MiB (`1,048,576 bytes`) for backward compatibility while precise telemetry stores raw `BigInt` byte counts.
- **Cumulative Network Deltas & Reboots (`computeCumulativeNetworkDeltas`):**
  - First sample sets `delta = 0`.
  - Normal sequence (`current >= previous` on same `bootId`): `delta = current - previous`.
  - Reboot (`bootId` changes between consecutive samples): `delta = current`.
  - Counter shrink without `bootId` change: `delta = 0` (never negative) and flags `counterResetDetected: true`.
- **Suspended & Terminated Server Policies:**
  - `SUSPENDED` servers preserve historical telemetry and open alerts read-only, reject monitoring enablement (`409`), and reject new agent telemetry (`403 SERVER_SUSPENDED`).
  - `TERMINATED` servers reject monitoring enablement (`409`), reject agent ingestion (`403 SERVER_TERMINATED`), and automatically revoke active monitoring credentials and resolve open connectivity alerts inside `updateAdminServerStatus(..., TERMINATED)`.

## 4. Storage Growth Estimates & TimeScaleDB Migration Threshold

Estimated raw row footprint (`server_metrics` + indexes): ~260–340 bytes/row (including heap tuple header, UUID/timestamp/bigint columns, and 3 B-tree indexes). At 1 sample/minute (`1,440` raw samples/server/day):

| Fleet Size | Raw Rows / Day | 7-Day Raw Storage (incl. indexes) | Rollups (30d 5m + 180d 1h + 730d 1d) | Recommended Action |
| :--- | :--- | :--- | :--- | :--- |
| **100 VPS** | 144,000 | ~350 MB | ~140 MB | Standard PostgreSQL + existing retention jobs |
| **1,000 VPS** | 1,440,000 | ~3.5 GB | ~1.4 GB | Standard PostgreSQL + table autovacuum tuning |
| **10,000 VPS** | 14,400,000 | ~35 GB | ~14 GB | Partition `server_metrics` by day/week or migrate to TimescaleDB hypertable |

**Recommendation:** Native PostgreSQL + Phase 10 tiered rollups cleanly serve up to ~2,500–5,000 servers at 1-minute cadence. Once sustained fleet volume approaches **5,000–10,000 VPS** (> 10M raw rows/day), introduce native PostgreSQL monthly/weekly range partitioning on `observedAt` or adopt TimescaleDB compression policies.

## 5. Alert Threshold Defaults (Owner-Adjustable via `.env`)

- `MONITORING_ALERT_CONSECUTIVE_SAMPLES=3`
- `MONITORING_ALERT_CPU_WARNING_PERCENT=85`, `CRITICAL=95`
- `MONITORING_ALERT_MEMORY_WARNING_PERCENT=85`, `CRITICAL=95`
- `MONITORING_ALERT_DISK_WARNING_PERCENT=85`, `CRITICAL=95`
- `MONITORING_ALERT_BANDWIDTH_WARNING_PERCENT=80`, `CRITICAL=100`
- Recovery applies a **5% hysteresis drop band** (e.g. `< 80%` clears an 85% warning) and never treats absent metrics as recovery.

## 6. Isolated Test Commands (`rajbull_vps_test`, Port `5004`)

```bash
cd /Users/ravisharma/Desktop/Rajbull/rajbull-vps/backend
npm run monitoring:test:seed
npm run monitoring:test:server
# In another terminal, optional synthetic sample push:
npm run monitoring:test:send -- --token "<monitoring_token>"
# Cleanup Phase 10 fixtures when finished (preserves Phase 9 prov-* fixtures):
npm run monitoring:test:cleanup
```
