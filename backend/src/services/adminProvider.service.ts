import { Prisma, ProductType } from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import { buildPaginationMeta } from '../utils/adminQuery.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditEvent } from './audit.service.js';

type ProviderWithCount = Prisma.ProviderGetPayload<{
  include: { _count: { select: { servers: true } } };
}>;

function mapProviderDto(row: ProviderWithCount) {
  return {
    id: row.id,
    name: row.name,
    websiteUrl: row.websiteUrl,
    providerType: row.providerType,
    description: row.description,
    supportedProductTypes: row.supportedProductTypes,
    availableRegions: row.availableRegions,
    contactEmail: row.contactEmail,
    contactPhone: row.contactPhone,
    accountReference: row.accountReference,
    internalNotes: row.internalNotes,
    isActive: row.isActive,
    associatedServerCount: row._count.servers,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listAdminProviders(params: {
  page: number;
  limit: number;
  isActive?: boolean;
  productType?: ProductType;
  search?: string;
  sortBy: 'createdAt' | 'name' | 'providerType';
  sortOrder: 'asc' | 'desc';
}) {
  const prisma = getPrismaClient();

  const where: Prisma.ProviderWhereInput = {
    ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
    ...(params.productType
      ? { supportedProductTypes: { has: params.productType } }
      : {}),
    ...(params.search
      ? {
          OR: [
            { name: { contains: params.search, mode: 'insensitive' } },
            { providerType: { contains: params.search, mode: 'insensitive' } },
            { accountReference: { contains: params.search, mode: 'insensitive' } },
            { availableRegions: { has: params.search } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.ProviderOrderByWithRelationInput = {
    [params.sortBy]: params.sortOrder,
  };

  const [total, rows] = await Promise.all([
    prisma.provider.count({ where }),
    prisma.provider.findMany({
      where,
      orderBy,
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      include: { _count: { select: { servers: true } } },
    }),
  ]);

  return {
    providers: rows.map(mapProviderDto),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getAdminProviderById(providerId: string) {
  const prisma = getPrismaClient();
  const row = await prisma.provider.findUnique({
    where: { id: providerId },
    include: {
      _count: { select: { servers: true } },
    },
  });

  if (!row) {
    throw new AppError('Provider not found', 404, 'PROVIDER_NOT_FOUND');
  }

  return mapProviderDto(row);
}

export async function createAdminProvider(params: {
  name: string;
  websiteUrl?: string | null;
  providerType: string;
  description?: string | null;
  supportedProductTypes: ProductType[];
  availableRegions: string[];
  contactEmail?: string | null;
  contactPhone?: string | null;
  accountReference?: string | null;
  internalNotes?: string | null;
  isActive: boolean;
  actorUserId: string;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();

  const existing = await prisma.provider.findFirst({
    where: { name: { equals: params.name, mode: 'insensitive' } },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(
      'An infrastructure provider with this name already exists',
      409,
      'PROVIDER_NAME_EXISTS',
    );
  }

  return prisma.$transaction(async (tx) => {
    const created = await tx.provider.create({
      data: {
        name: params.name,
        websiteUrl: params.websiteUrl ?? null,
        providerType: params.providerType,
        description: params.description ?? null,
        supportedProductTypes: [...new Set(params.supportedProductTypes)],
        availableRegions: [...new Set(params.availableRegions)],
        contactEmail: params.contactEmail ?? null,
        contactPhone: params.contactPhone ?? null,
        accountReference: params.accountReference ?? null,
        internalNotes: params.internalNotes ?? null,
        isActive: params.isActive,
      },
      include: { _count: { select: { servers: true } } },
    });

    await recordAuditEvent({
      actorUserId: params.actorUserId,
      action: 'PROVIDER_CREATED',
      resourceType: 'Provider',
      resourceId: created.id,
      metadata: {
        name: created.name,
        providerType: created.providerType,
        supportedProductTypes: created.supportedProductTypes,
        availableRegions: created.availableRegions,
        isActive: created.isActive,
      },
      ipAddress: params.ipAddress,
      tx,
    });

    return mapProviderDto(created);
  });
}

export async function updateAdminProvider(params: {
  providerId: string;
  data: {
    name?: string;
    websiteUrl?: string | null;
    providerType?: string;
    description?: string | null;
    supportedProductTypes?: ProductType[];
    availableRegions?: string[];
    contactEmail?: string | null;
    contactPhone?: string | null;
    accountReference?: string | null;
    internalNotes?: string | null;
  };
  actorUserId: string;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();

  if (params.data.name !== undefined) {
    const duplicate = await prisma.provider.findFirst({
      where: {
        name: { equals: params.data.name, mode: 'insensitive' },
        id: { not: params.providerId },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new AppError(
        'An infrastructure provider with this name already exists',
        409,
        'PROVIDER_NAME_EXISTS',
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.provider.findUnique({
      where: { id: params.providerId },
      select: { id: true, name: true },
    });
    if (!existing) {
      throw new AppError('Provider not found', 404, 'PROVIDER_NOT_FOUND');
    }

    const updated = await tx.provider.update({
      where: { id: existing.id },
      data: {
        ...(params.data.name !== undefined ? { name: params.data.name } : {}),
        ...(params.data.websiteUrl !== undefined
          ? { websiteUrl: params.data.websiteUrl }
          : {}),
        ...(params.data.providerType !== undefined
          ? { providerType: params.data.providerType }
          : {}),
        ...(params.data.description !== undefined
          ? { description: params.data.description }
          : {}),
        ...(params.data.supportedProductTypes !== undefined
          ? { supportedProductTypes: [...new Set(params.data.supportedProductTypes)] }
          : {}),
        ...(params.data.availableRegions !== undefined
          ? { availableRegions: [...new Set(params.data.availableRegions)] }
          : {}),
        ...(params.data.contactEmail !== undefined
          ? { contactEmail: params.data.contactEmail }
          : {}),
        ...(params.data.contactPhone !== undefined
          ? { contactPhone: params.data.contactPhone }
          : {}),
        ...(params.data.accountReference !== undefined
          ? { accountReference: params.data.accountReference }
          : {}),
        ...(params.data.internalNotes !== undefined
          ? { internalNotes: params.data.internalNotes }
          : {}),
      },
      include: { _count: { select: { servers: true } } },
    });

    await recordAuditEvent({
      actorUserId: params.actorUserId,
      action: 'PROVIDER_UPDATED',
      resourceType: 'Provider',
      resourceId: updated.id,
      metadata: {
        name: updated.name,
        changedFields: Object.keys(params.data),
      },
      ipAddress: params.ipAddress,
      tx,
    });

    return mapProviderDto(updated);
  });
}

export async function updateAdminProviderStatus(params: {
  providerId: string;
  isActive: boolean;
  reason?: string;
  actorUserId: string;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.provider.findUnique({
      where: { id: params.providerId },
      select: { id: true, name: true, isActive: true },
    });

    if (!existing) {
      throw new AppError('Provider not found', 404, 'PROVIDER_NOT_FOUND');
    }

    const updated = await tx.provider.update({
      where: { id: existing.id },
      data: { isActive: params.isActive },
      include: { _count: { select: { servers: true } } },
    });

    await recordAuditEvent({
      actorUserId: params.actorUserId,
      action: 'PROVIDER_STATUS_UPDATED',
      resourceType: 'Provider',
      resourceId: updated.id,
      metadata: {
        name: updated.name,
        previousIsActive: existing.isActive,
        newIsActive: updated.isActive,
        ...(params.reason ? { reason: params.reason } : {}),
      },
      ipAddress: params.ipAddress,
      tx,
    });

    return mapProviderDto(updated);
  });
}
