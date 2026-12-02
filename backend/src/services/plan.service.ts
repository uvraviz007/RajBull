import type {
  BillingCycle,
  PlanAvailabilityStatus,
  Prisma,
  ProductType,
  StorageType,
} from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import { AppError } from '../utils/AppError.js';
import { buildCyclePriceSummary, type CyclePriceSummary } from '../utils/billing.js';
import { recordAuditEvent } from './audit.service.js';

export interface PublicOsDto {
  id: string;
  name: string;
  slug: string;
  version: string;
  family: string;
  architecture: string;
  requiresLicense: boolean;
  priceModifierPaise: number;
}

export interface PublicPlanDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  productType: ProductType;
  cpuCores: number;
  ramMB: number;
  storageGB: number;
  storageType: StorageType;
  bandwidthLimitGB: number;
  networkSpeedMbps: number;
  ipv4Count: number;
  features: string[];
  isActive: boolean;
  isFeatured: boolean;
  availabilityStatus: PlanAvailabilityStatus;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
  prices: CyclePriceSummary[];
  operatingSystems: PublicOsDto[];
}

function mapPlanToDto(plan: {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  productType: ProductType;
  cpuCores: number;
  ramMB: number;
  storageGB: number;
  storageType: StorageType;
  bandwidthLimitGB: number;
  networkSpeedMbps: number;
  ipv4Count: number;
  features: string[];
  isActive: boolean;
  isFeatured: boolean;
  availabilityStatus: PlanAvailabilityStatus;
  displayOrder: number;
  createdAt: Date;
  updatedAt: Date;
  prices: Array<{
    billingCycle: BillingCycle;
    amountPaise: number;
    discountPaise: number;
    currency: string;
    isActive: boolean;
  }>;
  operatingSystems: Array<{
    operatingSystem: {
      id: string;
      name: string;
      slug: string;
      version: string;
      family: string;
      architecture: string;
      requiresLicense: boolean;
      priceModifierPaise: number;
      isActive: boolean;
    };
  }>;
}, includeInactiveChildRecords = false): PublicPlanDto {
  const prices = plan.prices
    .filter((p) => includeInactiveChildRecords || p.isActive)
    .map((p) =>
      buildCyclePriceSummary({
        billingCycle: p.billingCycle,
        amountPaise: p.amountPaise,
        discountPaise: p.discountPaise,
        currency: p.currency,
      }),
    );

  const operatingSystems = plan.operatingSystems
    .map((link) => link.operatingSystem)
    .filter((os) => includeInactiveChildRecords || os.isActive)
    .map((os) => ({
      id: os.id,
      name: os.name,
      slug: os.slug,
      version: os.version,
      family: os.family,
      architecture: os.architecture,
      requiresLicense: os.requiresLicense,
      priceModifierPaise: os.priceModifierPaise,
    }));

  return {
    id: plan.id,
    name: plan.name,
    slug: plan.slug,
    description: plan.description,
    productType: plan.productType,
    cpuCores: plan.cpuCores,
    ramMB: plan.ramMB,
    storageGB: plan.storageGB,
    storageType: plan.storageType,
    bandwidthLimitGB: plan.bandwidthLimitGB,
    networkSpeedMbps: plan.networkSpeedMbps,
    ipv4Count: plan.ipv4Count,
    features: plan.features,
    isActive: plan.isActive,
    isFeatured: plan.isFeatured,
    availabilityStatus: plan.availabilityStatus,
    displayOrder: plan.displayOrder,
    createdAt: plan.createdAt.toISOString(),
    updatedAt: plan.updatedAt.toISOString(),
    prices,
    operatingSystems,
  };
}

export async function listPublicPlans(filters: {
  category?: ProductType;
  availability?: PlanAvailabilityStatus;
  featured?: boolean;
  minCpu?: number;
  maxCpu?: number;
  minRamMb?: number;
  maxRamMb?: number;
  minPricePaise?: number;
  maxPricePaise?: number;
  billingCycle: BillingCycle;
  sortBy: 'displayOrder' | 'price' | 'cpu' | 'ram' | 'storage';
  sortOrder: 'asc' | 'desc';
  page: number;
  limit: number;
}): Promise<{
  plans: PublicPlanDto[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const prisma = getPrismaClient();

  const where: Prisma.PlanWhereInput = {
    isActive: true,
    ...(filters.category ? { productType: filters.category } : {}),
    ...(filters.availability ? { availabilityStatus: filters.availability } : {}),
    ...(filters.featured !== undefined ? { isFeatured: filters.featured } : {}),
    ...(filters.minCpu !== undefined || filters.maxCpu !== undefined
      ? {
          cpuCores: {
            ...(filters.minCpu !== undefined ? { gte: filters.minCpu } : {}),
            ...(filters.maxCpu !== undefined ? { lte: filters.maxCpu } : {}),
          },
        }
      : {}),
    ...(filters.minRamMb !== undefined || filters.maxRamMb !== undefined
      ? {
          ramMB: {
            ...(filters.minRamMb !== undefined ? { gte: filters.minRamMb } : {}),
            ...(filters.maxRamMb !== undefined ? { lte: filters.maxRamMb } : {}),
          },
        }
      : {}),
    prices: {
      some: {
        isActive: true,
        billingCycle: filters.billingCycle,
        ...(filters.minPricePaise !== undefined || filters.maxPricePaise !== undefined
          ? {
              amountPaise: {
                ...(filters.minPricePaise !== undefined
                  ? { gte: filters.minPricePaise }
                  : {}),
                ...(filters.maxPricePaise !== undefined
                  ? { lte: filters.maxPricePaise }
                  : {}),
              },
            }
          : {}),
      },
    },
  };

  const orderByMap: Record<string, Prisma.PlanOrderByWithRelationInput> = {
    displayOrder: { displayOrder: filters.sortOrder },
    cpu: { cpuCores: filters.sortOrder },
    ram: { ramMB: filters.sortOrder },
    storage: { storageGB: filters.sortOrder },
  };

  const rawPlans = await prisma.plan.findMany({
    where,
    orderBy:
      filters.sortBy === 'price'
        ? { displayOrder: 'asc' }
        : [orderByMap[filters.sortBy]!, { displayOrder: 'asc' }],
    include: {
      prices: { where: { isActive: true }, orderBy: { amountPaise: 'asc' } },
      operatingSystems: {
        include: { operatingSystem: true },
        orderBy: { operatingSystem: { name: 'asc' } },
      },
    },
  });

  let mapped = rawPlans.map((p) => mapPlanToDto(p, false));

  if (filters.sortBy === 'price') {
    mapped = mapped.sort((a, b) => {
      const aPrice =
        a.prices.find((p) => p.billingCycle === filters.billingCycle)?.netAmountPaise ??
        Number.MAX_SAFE_INTEGER;
      const bPrice =
        b.prices.find((p) => p.billingCycle === filters.billingCycle)?.netAmountPaise ??
        Number.MAX_SAFE_INTEGER;
      return filters.sortOrder === 'asc' ? aPrice - bPrice : bPrice - aPrice;
    });
  }

  const total = mapped.length;
  const totalPages = Math.max(1, Math.ceil(total / filters.limit));
  const offset = (filters.page - 1) * filters.limit;
  const paged = mapped.slice(offset, offset + filters.limit);

  return {
    plans: paged,
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages,
    },
  };
}

export async function getPublicPlanBySlug(slug: string): Promise<PublicPlanDto> {
  const prisma = getPrismaClient();
  const plan = await prisma.plan.findFirst({
    where: { slug, isActive: true },
    include: {
      prices: { where: { isActive: true }, orderBy: { amountPaise: 'asc' } },
      operatingSystems: {
        include: { operatingSystem: true },
        orderBy: { operatingSystem: { name: 'asc' } },
      },
    },
  });

  if (!plan) {
    throw new AppError('VPS plan not found', 404, 'PLAN_NOT_FOUND');
  }

  return mapPlanToDto(plan, false);
}

export async function getPublicPlanOperatingSystems(slug: string): Promise<PublicOsDto[]> {
  const plan = await getPublicPlanBySlug(slug);
  return plan.operatingSystems;
}

export async function listPublicOperatingSystems(): Promise<PublicOsDto[]> {
  const prisma = getPrismaClient();
  const rows = await prisma.operatingSystem.findMany({
    where: { isActive: true },
    orderBy: [{ family: 'asc' }, { name: 'asc' }, { version: 'desc' }],
    select: {
      id: true,
      name: true,
      slug: true,
      version: true,
      family: true,
      architecture: true,
      requiresLicense: true,
      priceModifierPaise: true,
    },
  });
  return rows;
}

export async function listAdminPlans(filters: {
  category?: ProductType;
  isActive?: boolean;
  availability?: PlanAvailabilityStatus;
  page: number;
  limit: number;
}): Promise<{
  plans: PublicPlanDto[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const prisma = getPrismaClient();
  const where: Prisma.PlanWhereInput = {
    ...(filters.category ? { productType: filters.category } : {}),
    ...(filters.isActive !== undefined ? { isActive: filters.isActive } : {}),
    ...(filters.availability ? { availabilityStatus: filters.availability } : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.plan.count({ where }),
    prisma.plan.findMany({
      where,
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
      include: {
        prices: { orderBy: { amountPaise: 'asc' } },
        operatingSystems: {
          include: { operatingSystem: true },
          orderBy: { operatingSystem: { name: 'asc' } },
        },
      },
    }),
  ]);

  return {
    plans: rows.map((r) => mapPlanToDto(r, true)),
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / filters.limit)),
    },
  };
}

export async function getAdminPlanById(id: string): Promise<PublicPlanDto> {
  const prisma = getPrismaClient();
  const plan = await prisma.plan.findUnique({
    where: { id },
    include: {
      prices: { orderBy: { amountPaise: 'asc' } },
      operatingSystems: {
        include: { operatingSystem: true },
        orderBy: { operatingSystem: { name: 'asc' } },
      },
    },
  });

  if (!plan) {
    throw new AppError('VPS plan not found', 404, 'PLAN_NOT_FOUND');
  }

  return mapPlanToDto(plan, true);
}

export async function createAdminPlan(
  input: {
    name: string;
    slug: string;
    description?: string;
    productType: ProductType;
    cpuCores: number;
    ramMB: number;
    storageGB: number;
    storageType: StorageType;
    bandwidthLimitGB: number;
    networkSpeedMbps: number;
    ipv4Count: number;
    features: string[];
    isActive: boolean;
    isFeatured: boolean;
    availabilityStatus: PlanAvailabilityStatus;
    displayOrder: number;
    prices: Array<{
      billingCycle: BillingCycle;
      amountPaise: number;
      discountPaise: number;
      currency: 'INR';
      isActive: boolean;
    }>;
    operatingSystemIds: string[];
  },
  actorUserId: string,
  ipAddress?: string | null,
): Promise<PublicPlanDto> {
  const prisma = getPrismaClient();

  const existingSlug = await prisma.plan.findUnique({
    where: { slug: input.slug },
    select: { id: true },
  });
  if (existingSlug) {
    throw new AppError('A plan with this slug already exists', 409, 'PLAN_SLUG_CONFLICT');
  }

  const osRows = await prisma.operatingSystem.findMany({
    where: { id: { in: input.operatingSystemIds } },
    select: { id: true, family: true },
  });
  if (osRows.length !== new Set(input.operatingSystemIds).size) {
    throw new AppError('One or more operating system IDs do not exist', 400, 'INVALID_OPERATING_SYSTEM');
  }

  const created = await prisma.$transaction(async (tx) => {
    const plan = await tx.plan.create({
      data: {
        name: input.name,
        slug: input.slug,
        description: input.description,
        productType: input.productType,
        cpuCores: input.cpuCores,
        ramMB: input.ramMB,
        storageGB: input.storageGB,
        storageType: input.storageType,
        bandwidthLimitGB: input.bandwidthLimitGB,
        networkSpeedMbps: input.networkSpeedMbps,
        ipv4Count: input.ipv4Count,
        features: input.features,
        isActive: input.isActive,
        isFeatured: input.isFeatured,
        availabilityStatus: input.availabilityStatus,
        displayOrder: input.displayOrder,
        prices: {
          create: input.prices.map((price) => ({
            billingCycle: price.billingCycle,
            amountPaise: price.amountPaise,
            discountPaise: price.discountPaise,
            currency: price.currency,
            isActive: price.isActive,
          })),
        },
        operatingSystems: {
          create: Array.from(new Set(input.operatingSystemIds)).map((osId) => ({
            operatingSystemId: osId,
          })),
        },
      },
      include: {
        prices: { orderBy: { amountPaise: 'asc' } },
        operatingSystems: { include: { operatingSystem: true } },
      },
    });

    return plan;
  });

  await recordAuditEvent({
    actorUserId,
    action: 'OWNER_PLAN_CREATED',
    resourceType: 'Plan',
    resourceId: created.id,
    metadata: { slug: created.slug, productType: created.productType },
    ipAddress,
  });

  return mapPlanToDto(created, true);
}

export async function updateAdminPlan(
  planId: string,
  input: {
    name?: string;
    description?: string | null;
    productType?: ProductType;
    cpuCores?: number;
    ramMB?: number;
    storageGB?: number;
    storageType?: StorageType;
    bandwidthLimitGB?: number;
    networkSpeedMbps?: number;
    ipv4Count?: number;
    features?: string[];
    isActive?: boolean;
    isFeatured?: boolean;
    availabilityStatus?: PlanAvailabilityStatus;
    displayOrder?: number;
    prices?: Array<{
      billingCycle: BillingCycle;
      amountPaise: number;
      discountPaise: number;
      currency: 'INR';
      isActive: boolean;
    }>;
    operatingSystemIds?: string[];
  },
  actorUserId: string,
  ipAddress?: string | null,
): Promise<PublicPlanDto> {
  const prisma = getPrismaClient();

  const existing = await prisma.plan.findUnique({ where: { id: planId } });
  if (!existing) {
    throw new AppError('VPS plan not found', 404, 'PLAN_NOT_FOUND');
  }

  if (input.operatingSystemIds) {
    const uniqueOsIds = Array.from(new Set(input.operatingSystemIds));
    const osCount = await prisma.operatingSystem.count({
      where: { id: { in: uniqueOsIds } },
    });
    if (osCount !== uniqueOsIds.length) {
      throw new AppError(
        'One or more operating system IDs do not exist',
        400,
        'INVALID_OPERATING_SYSTEM',
      );
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.plan.update({
      where: { id: planId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.productType !== undefined ? { productType: input.productType } : {}),
        ...(input.cpuCores !== undefined ? { cpuCores: input.cpuCores } : {}),
        ...(input.ramMB !== undefined ? { ramMB: input.ramMB } : {}),
        ...(input.storageGB !== undefined ? { storageGB: input.storageGB } : {}),
        ...(input.storageType !== undefined ? { storageType: input.storageType } : {}),
        ...(input.bandwidthLimitGB !== undefined
          ? { bandwidthLimitGB: input.bandwidthLimitGB }
          : {}),
        ...(input.networkSpeedMbps !== undefined
          ? { networkSpeedMbps: input.networkSpeedMbps }
          : {}),
        ...(input.ipv4Count !== undefined ? { ipv4Count: input.ipv4Count } : {}),
        ...(input.features !== undefined ? { features: input.features } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
        ...(input.availabilityStatus !== undefined
          ? { availabilityStatus: input.availabilityStatus }
          : {}),
        ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
      },
    });

    if (input.prices) {
      for (const price of input.prices) {
        await tx.planPrice.upsert({
          where: {
            planId_billingCycle_currency: {
              planId,
              billingCycle: price.billingCycle,
              currency: price.currency,
            },
          },
          update: {
            amountPaise: price.amountPaise,
            discountPaise: price.discountPaise,
            isActive: price.isActive,
          },
          create: {
            planId,
            billingCycle: price.billingCycle,
            amountPaise: price.amountPaise,
            discountPaise: price.discountPaise,
            currency: price.currency,
            isActive: price.isActive,
          },
        });
      }
    }

    if (input.operatingSystemIds) {
      await tx.planOperatingSystem.deleteMany({ where: { planId } });
      await tx.planOperatingSystem.createMany({
        data: Array.from(new Set(input.operatingSystemIds)).map((osId) => ({
          planId,
          operatingSystemId: osId,
        })),
      });
    }

    return tx.plan.findUniqueOrThrow({
      where: { id: planId },
      include: {
        prices: { orderBy: { amountPaise: 'asc' } },
        operatingSystems: { include: { operatingSystem: true } },
      },
    });
  });

  await recordAuditEvent({
    actorUserId,
    action: 'OWNER_PLAN_UPDATED',
    resourceType: 'Plan',
    resourceId: planId,
    metadata: { updatedFields: Object.keys(input) },
    ipAddress,
  });

  return mapPlanToDto(updated, true);
}

export async function updateAdminPlanStatus(
  planId: string,
  input: {
    isActive?: boolean;
    isFeatured?: boolean;
    availabilityStatus?: PlanAvailabilityStatus;
  },
  actorUserId: string,
  ipAddress?: string | null,
): Promise<PublicPlanDto> {
  const prisma = getPrismaClient();
  const existing = await prisma.plan.findUnique({ where: { id: planId } });
  if (!existing) {
    throw new AppError('VPS plan not found', 404, 'PLAN_NOT_FOUND');
  }

  const updated = await prisma.plan.update({
    where: { id: planId },
    data: {
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
      ...(input.availabilityStatus !== undefined
        ? { availabilityStatus: input.availabilityStatus }
        : {}),
    },
    include: {
      prices: { orderBy: { amountPaise: 'asc' } },
      operatingSystems: { include: { operatingSystem: true } },
    },
  });

  await recordAuditEvent({
    actorUserId,
    action: 'OWNER_PLAN_STATUS_UPDATED',
    resourceType: 'Plan',
    resourceId: planId,
    metadata: input,
    ipAddress,
  });

  return mapPlanToDto(updated, true);
}

export async function listAdminOperatingSystems(): Promise<PublicOsDto[]> {
  const prisma = getPrismaClient();
  const rows = await prisma.operatingSystem.findMany({
    orderBy: [{ family: 'asc' }, { name: 'asc' }],
  });
  return rows.map((os) => ({
    id: os.id,
    name: os.name,
    slug: os.slug,
    version: os.version,
    family: os.family,
    architecture: os.architecture,
    requiresLicense: os.requiresLicense,
    priceModifierPaise: os.priceModifierPaise,
  }));
}
