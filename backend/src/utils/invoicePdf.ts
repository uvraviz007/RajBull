function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function formatInrPaise(paise: number): string {
  const rupees = (paise / 100).toFixed(2);
  return `INR ${rupees}`;
}

export interface InvoicePdfInput {
  invoiceNumber: string;
  status: string;
  issuedAt: string | null;
  createdAt: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerCompany: string | null;
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  totalPaise: number;
  paymentReference: string | null;
  businessDisplayName: string | null;
  publicContactEmail: string | null;
  businessAddress: string | null;
  items: Array<{
    planName: string;
    billingCycle: string;
    quantity: number;
    totalPricePaise: number;
  }>;
}

/**
 * Generates a compact, standards-compliant PDF 1.4 statement buffer strictly
 * from stored invoice records without fabricating statutory tax details.
 */
export function buildInvoiceStatementPdf(input: InvoicePdfInput): Buffer {
  const issuerName = input.businessDisplayName ?? 'RAJBULL VPS';
  const lines: string[] = [
    `${issuerName} — Payment Receipt & Order Statement`,
    'Notice: Generated from stored transaction records (non-tax receipt; GST registration details not configured).',
    '------------------------------------------------------------------------',
    `Invoice Number : ${input.invoiceNumber}`,
    `Invoice Status : ${input.status}`,
    `Order Number   : ${input.orderNumber}`,
    `Issued At      : ${input.issuedAt ?? input.createdAt}`,
    `Payment Ref    : ${input.paymentReference ?? 'N/A'}`,
    '',
    `Billed To      : ${input.customerName} (${input.customerEmail})`,
    ...(input.customerCompany ? [`Company        : ${input.customerCompany}`] : []),
    ...(input.publicContactEmail ? [`Support Email  : ${input.publicContactEmail}`] : []),
    ...(input.businessAddress ? [`Issuer Address : ${input.businessAddress}`] : []),
    '',
    'Line Items:',
    ...input.items.map(
      (item, idx) =>
        `  ${idx + 1}. ${item.planName} | ${item.billingCycle} | Qty ${item.quantity} | ${formatInrPaise(item.totalPricePaise)}`,
    ),
    '',
    `Subtotal       : ${formatInrPaise(input.subtotalPaise)}`,
    `Discount       : ${formatInrPaise(input.discountPaise)}`,
    `Tax Recorded   : ${formatInrPaise(input.taxPaise)}`,
    `Total Amount   : ${formatInrPaise(input.totalPaise)}`,
  ];

  const streamOps: string[] = ['BT', '/F1 10 Tf', '50 760 Td', '14 TL'];
  lines.forEach((line, index) => {
    const escaped = escapePdfText(line);
    if (index === 0) {
      streamOps.push(`(${escaped}) Tj`);
    } else {
      streamOps.push(`T* (${escaped}) Tj`);
    }
  });
  streamOps.push('ET');
  const contentStream = `${streamOps.join('\n')}\n`;

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}endstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
