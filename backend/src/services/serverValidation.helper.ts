import {
  ConnectionProtocol,
  OsFamily,
  Prisma,
  ProductType,
  ServerStatus,
} from '@prisma/client';
import { AppError } from '../utils/AppError.js';

export function resolveDefaultConnectionSettings(
  osFamily: OsFamily,
  requestedProtocol?: ConnectionProtocol,
  requestedPort?: number,
): { connectionProtocol: ConnectionProtocol; connectionPort: number } {
  const defaultProtocol =
    osFamily === OsFamily.WINDOWS ? ConnectionProtocol.RDP : ConnectionProtocol.SSH;
  const protocol = requestedProtocol ?? defaultProtocol;

  if (osFamily === OsFamily.LINUX && protocol === ConnectionProtocol.RDP) {
    throw new AppError(
      'RDP connection protocol is not valid for Linux VPS instances',
      400,
      'INVALID_CONNECTION_PROTOCOL',
    );
  }

  const defaultPort = protocol === ConnectionProtocol.RDP ? 3389 : 22;
  const port = requestedPort ?? defaultPort;

  if (protocol === ConnectionProtocol.RDP && port === 22) {
    throw new AppError(
      'RDP connection protocol cannot use standard SSH port 22. Omit connectionPort to use default 3389 or provide an explicit RDP port.',
      400,
      'INVALID_CONNECTION_PORT',
    );
  }

  return {
    connectionProtocol: protocol,
    connectionPort: port,
  };
}

export async function validateProviderForServer(params: {
  tx: Prisma.TransactionClient;
  providerId: string;
  productType: ProductType;
  region?: string | null;
}) {
  const provider = await params.tx.provider.findUnique({
    where: { id: params.providerId },
    select: {
      id: true,
      name: true,
      isActive: true,
      supportedProductTypes: true,
      availableRegions: true,
    },
  });

  if (!provider) {
    throw new AppError('Infrastructure provider not found', 404, 'PROVIDER_NOT_FOUND');
  }

  if (!provider.isActive) {
    throw new AppError(
      'Selected infrastructure provider is inactive and cannot be assigned',
      409,
      'PROVIDER_INACTIVE',
    );
  }

  if (
    provider.supportedProductTypes.length > 0 &&
    !provider.supportedProductTypes.includes(params.productType)
  ) {
    throw new AppError(
      `Provider "${provider.name}" does not support ${params.productType} VPS services`,
      400,
      'PROVIDER_PRODUCT_TYPE_MISMATCH',
    );
  }

  if (
    params.region &&
    provider.availableRegions.length > 0 &&
    !provider.availableRegions.some(
      (allowed) => allowed.toLowerCase() === params.region!.toLowerCase(),
    )
  ) {
    throw new AppError(
      `Region "${params.region}" is not configured in provider "${provider.name}" available regions`,
      400,
      'PROVIDER_REGION_NOT_SUPPORTED',
    );
  }

  return provider;
}

export async function assertServerNetworkAndRefUniqueness(params: {
  tx: Prisma.TransactionClient;
  excludeServerId?: string;
  providerId?: string | null;
  providerServerId?: string | null;
  ipv4Address?: string | null;
  ipv6Address?: string | null;
  additionalIpv4Addresses?: string[];
  additionalIpv6Addresses?: string[];
}) {
  const notTerminatedWhere = {
    status: { not: ServerStatus.TERMINATED },
    ...(params.excludeServerId ? { id: { not: params.excludeServerId } } : {}),
  };

  if (params.providerId && params.providerServerId) {
    const refCollision = await params.tx.server.findFirst({
      where: {
        ...notTerminatedWhere,
        providerId: params.providerId,
        providerServerId: params.providerServerId,
      },
      select: { id: true },
    });

    if (refCollision) {
      throw new AppError(
        'This provider server reference is already assigned to another active VPS',
        409,
        'PROVIDER_SERVER_ID_ALREADY_USED',
      );
    }
  }

  const ipv4Candidates = Array.from(
    new Set([
      ...(params.ipv4Address ? [params.ipv4Address] : []),
      ...(params.additionalIpv4Addresses ?? []),
    ]),
  );

  if (ipv4Candidates.length > 0) {
    const ipv4Collision = await params.tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "servers"
      WHERE "status" <> 'TERMINATED'
        AND (${params.excludeServerId ?? null}::uuid IS NULL OR "id" <> ${params.excludeServerId ?? null}::uuid)
        AND (
          host("ipv4Address") = ANY(${ipv4Candidates}::text[])
          OR "additionalIpv4Addresses" && ${ipv4Candidates}::text[]
        )
      LIMIT 1
    `;

    if (ipv4Collision.length > 0) {
      throw new AppError(
        'One or more IPv4 addresses are already assigned to another active VPS',
        409,
        'IPV4_ALREADY_ASSIGNED',
      );
    }
  }

  const ipv6Candidates = Array.from(
    new Set([
      ...(params.ipv6Address ? [params.ipv6Address] : []),
      ...(params.additionalIpv6Addresses ?? []),
    ]),
  );

  if (ipv6Candidates.length > 0) {
    const ipv6Collision = await params.tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "servers"
      WHERE "status" <> 'TERMINATED'
        AND (${params.excludeServerId ?? null}::uuid IS NULL OR "id" <> ${params.excludeServerId ?? null}::uuid)
        AND (
          host("ipv6Address") = ANY(${ipv6Candidates}::text[])
          OR "additionalIpv6Addresses" && ${ipv6Candidates}::text[]
        )
      LIMIT 1
    `;

    if (ipv6Collision.length > 0) {
      throw new AppError(
        'One or more IPv6 addresses are already assigned to another active VPS',
        409,
        'IPV6_ALREADY_ASSIGNED',
      );
    }
  }
}

export function mapPrismaServerUniqueError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    const rawTarget = Array.isArray(error.meta?.target)
      ? error.meta.target.join(',')
      : String(error.meta?.target ?? '');

    if (rawTarget.includes('ipv4')) {
      throw new AppError(
        'This IPv4 address is already assigned to another active VPS',
        409,
        'IPV4_ALREADY_ASSIGNED',
      );
    }
    if (rawTarget.includes('ipv6')) {
      throw new AppError(
        'This IPv6 address is already assigned to another active VPS',
        409,
        'IPV6_ALREADY_ASSIGNED',
      );
    }
    if (rawTarget.includes('provider')) {
      throw new AppError(
        'This provider server reference is already assigned to another active VPS',
        409,
        'PROVIDER_SERVER_ID_ALREADY_USED',
      );
    }
    throw new AppError(
      'Operation conflicted with an existing active VPS resource record',
      409,
      'PROVISIONING_CONFLICT',
    );
  }
  throw error;
}
