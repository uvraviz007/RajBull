import { InvoiceStatus, Prisma } from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import {
  buildPaginationMeta,
  resolveDateRange,
  toPrismaDateFilter,
} from '../utils/adminQuery.js';
import { AppError } from '../utils/AppError.js';

const ADMIN_INVOICE_INCLUDE = {
  user: {
    select: { id: true, fullName: true, email: true, status: true },
  },
  order: {
    select: {
      id: true,
      orderNumber: true,
      status: true,
      taxRateBps: true,
      createdAt: true,
      items: {
        select: {
          id: true,
          billingCycle: true,
          quantity: true,
          hostname: true,
          unitPricePaise: true,
          osPricePaise: true,
          discountPaise: true,
          totalPricePaise: true,
          planSnapshot: true,
          operatingSystemSnapshot: true,
        },
      },
      payments: {
        orderBy: { createdAt: 'desc' as const },
        select: {
          id: true,
          provider: true,
          providerOrderId: true,
          providerPaymentId: true,
          amountPaise: true,
          verifiedAmountPaise: true,
          currency: true,
          status: true,
          capturedAt: true,
        },
      },
    },
  },
} satisfies Prisma.InvoiceInclude;

type AdminInvoiceRow = Prisma.InvoiceGetPayload<{
  include: typeof ADMIN_INVOICE_INCLUDE;
}>;

function mapAdminInvoiceDto(row: AdminInvoiceRow) {
  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    status: row.status,
    subtotalPaise: row.subtotalPaise,
    taxPaise: row.taxPaise,
    discountPaise: row.discountPaise,
    totalPaise: row.totalPaise,
    currency: row.currency,
    issuedAt: row.issuedAt ? row.issuedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    customer: row.user,
    order: {
      id: row.order.id,
      orderNumber: row.order.orderNumber,
      status: row.order.status,
      taxRateBps: row.order.taxRateBps,
      createdAt: row.order.createdAt.toISOString(),
      items: row.order.items,
      payments: row.order.payments.map((p) => ({
        ...p,
        capturedAt: p.capturedAt ? p.capturedAt.toISOString() : null,
      })),
    },
  };
}

export async function listAdminInvoices(params: {
  page: number;
  limit: number;
  status?: InvoiceStatus;
  customerId?: string;
  orderId?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
  sortBy: 'createdAt' | 'issuedAt' | 'totalPaise' | 'invoiceNumber';
  sortOrder: 'asc' | 'desc';
}) {
  const prisma = getPrismaClient();
  const { start, end } = resolveDateRange({
    startDate: params.startDate,
    endDate: params.endDate,
  });
  const dateFilter = toPrismaDateFilter(start, end);

  const where: Prisma.InvoiceWhereInput = {
    ...(params.status ? { status: params.status } : {}),
    ...(params.customerId ? { userId: params.customerId } : {}),
    ...(params.orderId ? { orderId: params.orderId } : {}),
    ...(dateFilter ? { createdAt: dateFilter } : {}),
    ...(params.search
      ? {
          OR: [
            { invoiceNumber: { contains: params.search, mode: 'insensitive' } },
            {
              order: {
                orderNumber: { contains: params.search, mode: 'insensitive' },
              },
            },
            { user: { email: { contains: params.search, mode: 'insensitive' } } },
            { user: { fullName: { contains: params.search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.InvoiceOrderByWithRelationInput = {
    [params.sortBy]: params.sortOrder,
  };

  const [total, rows] = await Promise.all([
    prisma.invoice.count({ where }),
    prisma.invoice.findMany({
      where,
      orderBy,
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      include: ADMIN_INVOICE_INCLUDE,
    }),
  ]);

  return {
    invoices: rows.map(mapAdminInvoiceDto),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getAdminInvoiceById(invoiceId: string) {
  const prisma = getPrismaClient();
  const row = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: ADMIN_INVOICE_INCLUDE,
  });

  if (!row) {
    throw new AppError('Invoice not found', 404, 'INVOICE_NOT_FOUND');
  }

  return mapAdminInvoiceDto(row);
}
