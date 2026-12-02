import { UserRole, UserStatus } from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditEvent } from './audit.service.js';

const SAFE_CUSTOMER_PROFILE_SELECT = {
  id: true,
  fullName: true,
  email: true,
  phoneNumber: true,
  companyName: true,
  role: true,
  status: true,
  emailVerifiedAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function getCustomerProfile(userId: string) {
  const prisma = getPrismaClient();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      ...SAFE_CUSTOMER_PROFILE_SELECT,
      deletedAt: true,
    },
  });

  if (
    !user ||
    user.role !== UserRole.CUSTOMER ||
    user.deletedAt !== null ||
    user.status !== UserStatus.ACTIVE
  ) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }

  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phoneNumber: user.phoneNumber,
    companyName: user.companyName,
    role: user.role,
    status: user.status,
    emailVerified: user.emailVerifiedAt !== null,
    emailVerifiedAt: user.emailVerifiedAt
      ? user.emailVerifiedAt.toISOString()
      : null,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export async function updateCustomerProfile(params: {
  userId: string;
  data: {
    fullName?: string;
    phoneNumber?: string | null;
    companyName?: string | null;
  };
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { id: params.userId },
      select: { id: true, role: true, status: true, deletedAt: true },
    });

    if (
      !existing ||
      existing.role !== UserRole.CUSTOMER ||
      existing.deletedAt !== null ||
      existing.status !== UserStatus.ACTIVE
    ) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
    }

    const updated = await tx.user.update({
      where: { id: existing.id },
      data: {
        ...(params.data.fullName !== undefined
          ? { fullName: params.data.fullName }
          : {}),
        ...(params.data.phoneNumber !== undefined
          ? { phoneNumber: params.data.phoneNumber }
          : {}),
        ...(params.data.companyName !== undefined
          ? { companyName: params.data.companyName }
          : {}),
      },
      select: SAFE_CUSTOMER_PROFILE_SELECT,
    });

    await recordAuditEvent({
      actorUserId: existing.id,
      action: 'CUSTOMER_PROFILE_UPDATED',
      resourceType: 'User',
      resourceId: existing.id,
      metadata: {
        changedFields: Object.keys(params.data),
      },
      ipAddress: params.ipAddress,
      tx,
    });

    return {
      id: updated.id,
      fullName: updated.fullName,
      email: updated.email,
      phoneNumber: updated.phoneNumber,
      companyName: updated.companyName,
      role: updated.role,
      status: updated.status,
      emailVerified: updated.emailVerifiedAt !== null,
      emailVerifiedAt: updated.emailVerifiedAt
        ? updated.emailVerifiedAt.toISOString()
        : null,
      lastLoginAt: updated.lastLoginAt ? updated.lastLoginAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  });
}
