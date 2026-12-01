import { getPrismaClient } from '../lib/prisma.js';
import { recordAuditEvent } from './audit.service.js';

const DEFAULT_SETTINGS_KEY = 'default';

export interface AdminSettingsDto {
  businessDisplayName: string | null;
  publicContactEmail: string | null;
  publicContactPhone: string | null;
  businessAddress: string | null;
  defaultDisplayTimezone: string | null;
  publicWebsiteUrl: string | null;
  updatedAt: string | null;
  updatedBy: {
    id: string;
    fullName: string;
    email: string;
  } | null;
}

export async function getAdminSettings(): Promise<AdminSettingsDto> {
  const prisma = getPrismaClient();
  const record = await prisma.platformSetting.findUnique({
    where: { key: DEFAULT_SETTINGS_KEY },
    include: {
      updatedBy: {
        select: { id: true, fullName: true, email: true },
      },
    },
  });

  if (!record) {
    return {
      businessDisplayName: null,
      publicContactEmail: null,
      publicContactPhone: null,
      businessAddress: null,
      defaultDisplayTimezone: null,
      publicWebsiteUrl: null,
      updatedAt: null,
      updatedBy: null,
    };
  }

  return {
    businessDisplayName: record.businessDisplayName,
    publicContactEmail: record.publicContactEmail,
    publicContactPhone: record.publicContactPhone,
    businessAddress: record.businessAddress,
    defaultDisplayTimezone: record.defaultDisplayTimezone,
    publicWebsiteUrl: record.publicWebsiteUrl,
    updatedAt: record.updatedAt.toISOString(),
    updatedBy: record.updatedBy,
  };
}

export async function updateAdminSettings(params: {
  data: {
    businessDisplayName?: string | null;
    publicContactEmail?: string | null;
    publicContactPhone?: string | null;
    businessAddress?: string | null;
    defaultDisplayTimezone?: string | null;
    publicWebsiteUrl?: string | null;
  };
  actorUserId: string;
  ipAddress?: string | null;
}): Promise<AdminSettingsDto> {
  const prisma = getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.platformSetting.findUnique({
      where: { key: DEFAULT_SETTINGS_KEY },
    });

    const updated = await tx.platformSetting.upsert({
      where: { key: DEFAULT_SETTINGS_KEY },
      create: {
        key: DEFAULT_SETTINGS_KEY,
        businessDisplayName: params.data.businessDisplayName ?? null,
        publicContactEmail: params.data.publicContactEmail ?? null,
        publicContactPhone: params.data.publicContactPhone ?? null,
        businessAddress: params.data.businessAddress ?? null,
        defaultDisplayTimezone: params.data.defaultDisplayTimezone ?? null,
        publicWebsiteUrl: params.data.publicWebsiteUrl ?? null,
        updatedByUserId: params.actorUserId,
      },
      update: {
        ...(params.data.businessDisplayName !== undefined
          ? { businessDisplayName: params.data.businessDisplayName }
          : {}),
        ...(params.data.publicContactEmail !== undefined
          ? { publicContactEmail: params.data.publicContactEmail }
          : {}),
        ...(params.data.publicContactPhone !== undefined
          ? { publicContactPhone: params.data.publicContactPhone }
          : {}),
        ...(params.data.businessAddress !== undefined
          ? { businessAddress: params.data.businessAddress }
          : {}),
        ...(params.data.defaultDisplayTimezone !== undefined
          ? { defaultDisplayTimezone: params.data.defaultDisplayTimezone }
          : {}),
        ...(params.data.publicWebsiteUrl !== undefined
          ? { publicWebsiteUrl: params.data.publicWebsiteUrl }
          : {}),
        updatedByUserId: params.actorUserId,
      },
      include: {
        updatedBy: {
          select: { id: true, fullName: true, email: true },
        },
      },
    });

    await recordAuditEvent({
      actorUserId: params.actorUserId,
      action: 'ADMIN_SETTINGS_UPDATED',
      resourceType: 'PlatformSetting',
      resourceId: updated.id,
      metadata: {
        changedFields: Object.keys(params.data),
        hadExistingRecord: Boolean(existing),
      },
      ipAddress: params.ipAddress,
      tx,
    });

    return {
      businessDisplayName: updated.businessDisplayName,
      publicContactEmail: updated.publicContactEmail,
      publicContactPhone: updated.publicContactPhone,
      businessAddress: updated.businessAddress,
      defaultDisplayTimezone: updated.defaultDisplayTimezone,
      publicWebsiteUrl: updated.publicWebsiteUrl,
      updatedAt: updated.updatedAt.toISOString(),
      updatedBy: updated.updatedBy,
    };
  });
}
