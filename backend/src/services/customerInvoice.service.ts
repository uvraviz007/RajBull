import { InvoiceStatus, Prisma } from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import {
  buildPaginationMeta,
  resolveDateRange,
  toPrismaDateFilter,
} from '../utils/adminQuery.js';
import { AppError } from '../utils/AppError.js';
import { buildInvoiceStatementPdf } from '../utils/invoicePdf.js';

const CUSTOMER_INVOICE_INCLUDE = {
  user: {
    select: {
      id: true,
      fullName: true,
      email: true,
      phoneNumber: true,
      companyName: true,
    },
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
          hostname: true,
          quantity: true,
          unitPricePaise: true,
          osPricePaise: true,
          discountPaise: true,
          totalPricePaise: true,
          planSnapshot: true,
          operatingSystemSnapshot: true,
          plan: {
            select: { id: true, name: true, slug: true, productType: true },
          },
        },
      },
      payments: {
        where: { status: 'CAPTURED' },
        orderBy: { capturedAt: 'desc' as const },
        take: 1,
        select: {
          id: true,
          providerOrderId: true,
          providerPaymentId: true,
          paymentMethod: true,
          capturedAt: true,
        },
      },
    },
  },
} satisfies Prisma.InvoiceInclude;

type CustomerInvoiceRow = Prisma.InvoiceGetPayload<{
  include: typeof CUSTOMER_INVOICE_INCLUDE;
}>;

function mapCustomerInvoiceDto(
  row: CustomerInvoiceRow,
  issuer: {
    businessDisplayName: string | null;
    publicContactEmail: string | null;
    businessAddress: string | null;
  } | null,
) {
  const capturedPayment = row.order.payments[0] ?? null;

  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    status: row.status,
    isTaxInvoice: false,
    legalNotice:
      'Payment receipt and order statement derived from stored database records. Statutory GST registration details are not configured.',
    subtotalPaise: row.subtotalPaise,
    discountPaise: row.discountPaise,
    taxPaise: row.taxPaise,
    taxRateBps: row.order.taxRateBps,
    totalPaise: row.totalPaise,
    currency: row.currency,
    issuedAt: row.issuedAt ? row.issuedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    billingCustomer: {
      fullName: row.user.fullName,
      email: row.user.email,
      phoneNumber: row.user.phoneNumber,
      companyName: row.user.companyName,
    },
    issuerBusiness: issuer
      ? {
          businessDisplayName: issuer.businessDisplayName,
          publicContactEmail: issuer.publicContactEmail,
          businessAddress: issuer.businessAddress,
        }
      : null,
    order: {
      id: row.order.id,
      orderNumber: row.order.orderNumber,
      status: row.order.status,
      createdAt: row.order.createdAt.toISOString(),
      items: row.order.items.map((item) => ({
        id: item.id,
        planName: item.plan.name,
        planSlug: item.plan.slug,
        productType: item.plan.productType,
        billingCycle: item.billingCycle,
        hostname: item.hostname,
        quantity: item.quantity,
        unitPricePaise: item.unitPricePaise,
        osPricePaise: item.osPricePaise,
        discountPaise: item.discountPaise,
        totalPricePaise: item.totalPricePaise,
        planSnapshot: item.planSnapshot,
        operatingSystemSnapshot: item.operatingSystemSnapshot,
      })),
    },
    paymentReference: capturedPayment
      ? {
          paymentId: capturedPayment.id,
          transactionId:
            capturedPayment.providerPaymentId ?? capturedPayment.providerOrderId,
          paymentMethod: capturedPayment.paymentMethod,
          capturedAt: capturedPayment.capturedAt
            ? capturedPayment.capturedAt.toISOString()
            : null,
        }
      : null,
  };
}

export async function listCustomerInvoices(params: {
  userId: string;
  page: number;
  limit: number;
  status?: InvoiceStatus;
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
  const createdAtFilter = toPrismaDateFilter(start, end);

  const where: Prisma.InvoiceWhereInput = {
    userId: params.userId,
    ...(params.status ? { status: params.status } : {}),
    ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
  };

  const orderBy: Prisma.InvoiceOrderByWithRelationInput = {
    [params.sortBy]: params.sortOrder,
  };

  const [total, rows, issuer] = await Promise.all([
    prisma.invoice.count({ where }),
    prisma.invoice.findMany({
      where,
      orderBy,
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      include: CUSTOMER_INVOICE_INCLUDE,
    }),
    prisma.platformSetting.findUnique({
      where: { key: 'default' },
      select: {
        businessDisplayName: true,
        publicContactEmail: true,
        businessAddress: true,
      },
    }),
  ]);

  return {
    invoices: rows.map((r) => mapCustomerInvoiceDto(r, issuer)),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getCustomerInvoiceById(params: {
  userId: string;
  invoiceId: string;
}) {
  const prisma = getPrismaClient();
  const [row, issuer] = await Promise.all([
    prisma.invoice.findUnique({
      where: { id: params.invoiceId },
      include: CUSTOMER_INVOICE_INCLUDE,
    }),
    prisma.platformSetting.findUnique({
      where: { key: 'default' },
      select: {
        businessDisplayName: true,
        publicContactEmail: true,
        businessAddress: true,
      },
    }),
  ]);

  if (!row) {
    throw new AppError('Invoice not found', 404, 'INVOICE_NOT_FOUND');
  }

  if (row.userId !== params.userId) {
    throw new AppError('Access to requested invoice is denied', 403, 'FORBIDDEN');
  }

  return mapCustomerInvoiceDto(row, issuer);
}

export async function downloadCustomerInvoicePdf(params: {
  userId: string;
  invoiceId: string;
}): Promise<{ filename: string; pdfBuffer: Buffer }> {
  const invoice = await getCustomerInvoiceById(params);
  const safeFileSlug = invoice.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '_');

  const pdfBuffer = buildInvoiceStatementPdf({
    invoiceNumber: invoice.invoiceNumber,
    status: invoice.status,
    issuedAt: invoice.issuedAt,
    createdAt: invoice.createdAt,
    orderNumber: invoice.order.orderNumber,
    customerName: invoice.billingCustomer.fullName,
    customerEmail: invoice.billingCustomer.email,
    customerCompany: invoice.billingCustomer.companyName,
    subtotalPaise: invoice.subtotalPaise,
    discountPaise: invoice.discountPaise,
    taxPaise: invoice.taxPaise,
    totalPaise: invoice.totalPaise,
    paymentReference: invoice.paymentReference?.transactionId ?? null,
    businessDisplayName: invoice.issuerBusiness?.businessDisplayName ?? null,
    publicContactEmail: invoice.issuerBusiness?.publicContactEmail ?? null,
    businessAddress: invoice.issuerBusiness?.businessAddress ?? null,
    items: invoice.order.items.map((item) => ({
      planName: item.planName,
      billingCycle: item.billingCycle,
      quantity: item.quantity,
      totalPricePaise: item.totalPricePaise,
    })),
  });

  return {
    filename: `RAJBULL-${safeFileSlug}.pdf`,
    pdfBuffer,
  };
}
