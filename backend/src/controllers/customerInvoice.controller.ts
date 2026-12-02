import type { Request, Response } from 'express';
import {
  downloadCustomerInvoicePdf,
  getCustomerInvoiceById,
  listCustomerInvoices,
} from '../services/customerInvoice.service.js';
import { AppError } from '../utils/AppError.js';
import {
  customerInvoiceIdParamSchema,
  customerListInvoicesQuerySchema,
} from '../validators/customerInvoice.validator.js';

function getCustomerUserId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

export async function getCustomerInvoicesController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const query = customerListInvoicesQuerySchema.parse(req.query);
  const result = await listCustomerInvoices({ userId, ...query });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer invoices retrieved successfully',
    data: result,
  });
}

export async function getCustomerInvoiceDetailController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const { invoiceId } = customerInvoiceIdParamSchema.parse(req.params);
  const invoice = await getCustomerInvoiceById({ userId, invoiceId });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer invoice details retrieved successfully',
    data: { invoice },
  });
}

export async function downloadCustomerInvoiceController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const { invoiceId } = customerInvoiceIdParamSchema.parse(req.params);
  const { filename, pdfBuffer } = await downloadCustomerInvoicePdf({
    userId,
    invoiceId,
  });

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Length', String(pdfBuffer.length));
  res.status(200).send(pdfBuffer);
}
