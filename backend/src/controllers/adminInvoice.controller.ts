import type { Request, Response } from 'express';
import {
  getAdminInvoiceById,
  listAdminInvoices,
} from '../services/adminInvoice.service.js';
import {
  adminInvoiceIdParamSchema,
  adminListInvoicesQuerySchema,
} from '../validators/adminInvoice.validator.js';

export async function getAdminInvoices(req: Request, res: Response): Promise<void> {
  const query = adminListInvoicesQuerySchema.parse(req.query);
  const result = await listAdminInvoices(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Admin invoices retrieved successfully',
    data: result,
  });
}

export async function getAdminInvoiceDetail(req: Request, res: Response): Promise<void> {
  const { invoiceId } = adminInvoiceIdParamSchema.parse(req.params);
  const invoice = await getAdminInvoiceById(invoiceId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Admin invoice details retrieved successfully',
    data: { invoice },
  });
}
