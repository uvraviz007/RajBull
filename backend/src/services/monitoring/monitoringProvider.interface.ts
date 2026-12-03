export type ProviderAdapterCapabilityStatus =
  | 'NOT_SUPPORTED'
  | 'NOT_CONFIGURED'
  | 'READY';

export interface ProviderMonitoringFetchResult {
  status: 'NOT_SUPPORTED' | 'NOT_CONFIGURED' | 'OK' | 'ERROR';
  message: string;
  observedAt?: string;
}

/**
 * Clean extensibility contract for upstream VPS infrastructure providers.
 * Implementations MUST only connect to official documented provider APIs with
 * explicitly configured credentials and MUST NEVER fabricate metrics.
 */
export interface ProviderMonitoringAdapter {
  readonly providerKey: string;
  readonly capabilityStatus: ProviderAdapterCapabilityStatus;
  fetchServerTelemetry(params: {
    providerId: string;
    providerName: string;
    providerServerId: string | null;
  }): Promise<ProviderMonitoringFetchResult>;
}

export class UnsupportedProviderMonitoringAdapter implements ProviderMonitoringAdapter {
  public readonly capabilityStatus: ProviderAdapterCapabilityStatus = 'NOT_SUPPORTED';

  constructor(public readonly providerKey: string) {}

  async fetchServerTelemetry(params: {
    providerId: string;
    providerName: string;
    providerServerId: string | null;
  }): Promise<ProviderMonitoringFetchResult> {
    return {
      status: 'NOT_SUPPORTED',
      message: `Upstream monitoring API integration is not configured for provider "${params.providerName}" (${this.providerKey}). Use LIGHTWEIGHT_AGENT telemetry.`,
    };
  }
}

const ADAPTER_REGISTRY = new Map<string, ProviderMonitoringAdapter>();

export function registerProviderMonitoringAdapter(
  providerType: string,
  adapter: ProviderMonitoringAdapter,
): void {
  ADAPTER_REGISTRY.set(providerType.trim().toLowerCase(), adapter);
}

export function getProviderMonitoringAdapter(providerType: string): ProviderMonitoringAdapter {
  const normalized = providerType.trim().toLowerCase();
  return ADAPTER_REGISTRY.get(normalized) ?? new UnsupportedProviderMonitoringAdapter(normalized || 'unknown');
}
