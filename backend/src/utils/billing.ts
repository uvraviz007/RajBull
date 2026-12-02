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

/**
 * Adds exact calendar months in UTC while clamping end-of-month overflow
 * (e.g., Jan 31 + 1 month -> Feb 28/29 UTC) instead of naive fixed-day heuristics.
 */
export function addUtcCalendarMonths(anchorDate: Date, months: number): Date {
  const year = anchorDate.getUTCFullYear();
  const month = anchorDate.getUTCMonth();
  const day = anchorDate.getUTCDate();

  const totalMonths = month + months;
  const targetYear = year + Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;

  const daysInTargetMonth = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0),
  ).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);

  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      clampedDay,
      anchorDate.getUTCHours(),
      anchorDate.getUTCMinutes(),
      anchorDate.getUTCSeconds(),
      anchorDate.getUTCMilliseconds(),
    ),
  );
}

/**
 * Computes subscription lifecycle bounds starting from actual provisioning activation timestamp.
 */
export function computeSubscriptionPeriod(params: {
  startDate: Date;
  billingCycle: BillingCycle;
}): {
  startDate: Date;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  nextRenewalDate: Date;
} {
  const months = BILLING_CYCLE_MONTHS[params.billingCycle];
  const periodEnd = addUtcCalendarMonths(params.startDate, months);

  return {
    startDate: params.startDate,
    currentPeriodStart: params.startDate,
    currentPeriodEnd: periodEnd,
    nextRenewalDate: periodEnd,
  };
}
