import { BillingCycle } from '@prisma/client';

export const BILLING_CYCLE_MONTHS: Record<BillingCycle, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  HALF_YEARLY: 6,
  YEARLY: 12,
};

export const BILLING_CYCLE_LABELS: Record<BillingCycle, string> = {
  MONTHLY: 'Monthly',
  QUARTERLY: 'Quarterly (3 Months)',
  HALF_YEARLY: 'Half-Yearly (6 Months)',
  YEARLY: 'Yearly (12 Months)',
};

export interface CyclePriceSummary {
  billingCycle: BillingCycle;
  label: string;
  months: number;
  amountPaise: number;
  discountPaise: number;
  netAmountPaise: number;
  effectiveMonthlyPaise: number;
  currency: string;
}

/**
 * Computes exact integer paise cycle totals and derived effective monthly comparison rate.
 */
export function buildCyclePriceSummary(params: {
  billingCycle: BillingCycle;
  amountPaise: number;
  discountPaise: number;
  currency: string;
}): CyclePriceSummary {
  const months = BILLING_CYCLE_MONTHS[params.billingCycle];
  const safeDiscount = Math.min(Math.max(0, params.discountPaise), params.amountPaise);
  const netAmountPaise = params.amountPaise - safeDiscount;
  const effectiveMonthlyPaise = Math.round(netAmountPaise / months);

  return {
    billingCycle: params.billingCycle,
    label: BILLING_CYCLE_LABELS[params.billingCycle],
    months,
    amountPaise: params.amountPaise,
    discountPaise: safeDiscount,
    netAmountPaise,
    effectiveMonthlyPaise,
    currency: params.currency,
  };
}

/**
 * Computes tax in integer paise from basis points (100 bps = 1%).
 */
export function computeTaxPaise(taxableAmountPaise: number, taxRateBps: number): number {
  if (taxRateBps <= 0 || taxableAmountPaise <= 0) {
    return 0;
  }
  return Math.round((taxableAmountPaise * taxRateBps) / 10000);
}
