import {
  BillingCycle,
  PlanAvailabilityStatus,
  ServerStatus,
  SubscriptionStatus,
} from '@prisma/client';
import { env } from '../config/env.js';
import { getPrismaClient } from '../lib/prisma.js';
import { AppError } from '../utils/AppError.js';
import {
  BILLING_CYCLE_LABELS,
  BILLING_CYCLE_MONTHS,
  computeTaxPaise,
} from '../utils/billing.js';

const UPGRADE_PRORATION_POLICY_NOTE =
  'Mid-cycle upgrade proration policy is not yet defined. A business decision is required (e.g., remaining-day proration, credit carry-forward, or next-cycle switching) before financial upgrade charges can be generated.';

function isStrictHardwareUpgrade(params: {
  currentCpu: number;
  currentRam: number;
  currentStorage: number;
  targetCpu: number;
  targetRam: number;
  targetStorage: number;
}): boolean {
  const noDowngrade =
    params.targetCpu >= params.currentCpu &&
    params.targetRam >= params.currentRam &&
    params.targetStorage >= params.currentStorage;

  const atLeastOneHigher =
    params.targetCpu > params.currentCpu ||
    params.targetRam > params.currentRam ||
    params.targetStorage > params.currentStorage;

  return noDowngrade && atLeastOneHigher;
}

async function loadOwnedServerForUpgrade(params: {
  userId: string;
  serverId: string;
}) {
  const prisma = getPrismaClient();
  const server = await prisma.server.findUnique({
    where: { id: params.serverId },
    select: {
      id: true,
      userId: true,
      hostname: true,
      operatingSystemId: true,
      cpuCores: true,
      ramMB: true,
      storageGB: true,
      status: true,
      operatingSystem: {
        select: {
          id: true,
          name: true,
          slug: true,
          version: true,
          family: true,
          priceModifierPaise: true,
          isActive: true,
        },
      },
      subscription: {
        select: {
          id: true,
          status: true,
          billingCycle: true,
          renewalPricePaise: true,
          currency: true,
          currentPeriodEnd: true,
          plan: {
            select: {
              id: true,
              name: true,
              slug: true,
              productType: true,
              cpuCores: true,
              ramMB: true,
              storageGB: true,
            },
          },
        },
      },
    },
  });

  if (!server) {
    throw new AppError('Server not found', 404, 'SERVER_NOT_FOUND');
  }

  if (server.userId !== params.userId) {
    throw new AppError('Access to requested server is denied', 403, 'FORBIDDEN');
  }

  return server;
}

export async function getCustomerServerUpgradeOptions(params: {
  userId: string;
  serverId: string;
}) {
  const prisma = getPrismaClient();
  const server = await loadOwnedServerForUpgrade(params);
  const currentPlan = server.subscription.plan;

  const isServerActive = server.status === ServerStatus.ACTIVE;
  const isSubActive = server.subscription.status === SubscriptionStatus.ACTIVE;
  const eligible = isServerActive && isSubActive && server.operatingSystem.isActive;

  if (!eligible) {
    let ineligibleReason = 'Server is not currently eligible for upgrade.';
    if (!isServerActive) {
      ineligibleReason = `Server status "${server.status}" is not eligible; server must be ACTIVE.`;
    } else if (!isSubActive) {
      ineligibleReason = `Subscription status "${server.subscription.status}" is not eligible; subscription must be ACTIVE.`;
    } else if (!server.operatingSystem.isActive) {
      ineligibleReason = 'Current operating system is no longer active for new plan upgrades.';
    }

    return {
      eligible: false,
      ineligibleReason,
      prorationAvailable: false,
      prorationPolicyStatus: 'PRORATION_POLICY_NOT_DEFINED',
      prorationPolicyNote: UPGRADE_PRORATION_POLICY_NOTE,
      currentServer: {
        id: server.id,
        hostname: server.hostname,
        status: server.status,
        productType: currentPlan.productType,
        cpuCores: server.cpuCores,
        ramMB: server.ramMB,
        storageGB: server.storageGB,
        currentPlanId: currentPlan.id,
        currentPlanSlug: currentPlan.slug,
        currentPlanName: currentPlan.name,
        currentBillingCycle: server.subscription.billingCycle,
        operatingSystemId: server.operatingSystem.id,
      },
      options: [],
    };
  }

  const candidatePlans = await prisma.plan.findMany({
    where: {
      id: { not: currentPlan.id },
      isActive: true,
      productType: currentPlan.productType,
      availabilityStatus: {
        in: [PlanAvailabilityStatus.AVAILABLE, PlanAvailabilityStatus.LIMITED],
      },
      operatingSystems: {
        some: { operatingSystemId: server.operatingSystemId },
      },
      cpuCores: { gte: server.cpuCores },
      ramMB: { gte: server.ramMB },
      storageGB: { gte: server.storageGB },
    },
    orderBy: { displayOrder: 'asc' },
    include: {
      prices: {
        where: { isActive: true, currency: 'INR' },
        orderBy: { amountPaise: 'asc' },
      },
    },
  });

  const taxRateBps = env.DEFAULT_TAX_RATE_BPS;
  const osModifierMonthly = server.operatingSystem.priceModifierPaise;

  const options = candidatePlans
    .filter((plan) =>
      isStrictHardwareUpgrade({
        currentCpu: server.cpuCores,
        currentRam: server.ramMB,
        currentStorage: server.storageGB,
        targetCpu: plan.cpuCores,
        targetRam: plan.ramMB,
        targetStorage: plan.storageGB,
      }),
    )
    .filter((plan) => plan.prices.length > 0)
    .map((plan) => ({
      planId: plan.id,
      name: plan.name,
      slug: plan.slug,
      productType: plan.productType,
      availabilityStatus: plan.availabilityStatus,
      specs: {
        cpuCores: plan.cpuCores,
        ramMB: plan.ramMB,
        storageGB: plan.storageGB,
        storageType: plan.storageType,
        bandwidthLimitGB: plan.bandwidthLimitGB,
        networkSpeedMbps: plan.networkSpeedMbps,
        ipv4Count: plan.ipv4Count,
      },
      specDelta: {
        cpuCoresAdded: plan.cpuCores - server.cpuCores,
        ramMBAdded: plan.ramMB - server.ramMB,
        storageGBAdded: plan.storageGB - server.storageGB,
      },
      cyclePricing: plan.prices.map((price) => {
        const months = BILLING_CYCLE_MONTHS[price.billingCycle];
        const osModifierPaise = osModifierMonthly * months;
        const discountPaise = Math.min(price.discountPaise, price.amountPaise);
        const subtotalPaise = price.amountPaise + osModifierPaise;
        const taxablePaise = subtotalPaise - discountPaise;
        const taxPaise = computeTaxPaise(taxablePaise, taxRateBps);
        return {
          billingCycle: price.billingCycle,
          billingCycleLabel: BILLING_CYCLE_LABELS[price.billingCycle],
          months,
          currency: 'INR',
          baseAmountPaise: price.amountPaise,
          osModifierPaise,
          discountPaise,
          taxRateBps,
          taxPaise,
          totalCyclePaise: taxablePaise + taxPaise,
        };
      }),
    }));

  return {
    eligible: true,
    ineligibleReason: null,
    prorationAvailable: false,
    prorationPolicyStatus: 'PRORATION_POLICY_NOT_DEFINED',
    prorationPolicyNote: UPGRADE_PRORATION_POLICY_NOTE,
    currentServer: {
      id: server.id,
      hostname: server.hostname,
      status: server.status,
      productType: currentPlan.productType,
      cpuCores: server.cpuCores,
      ramMB: server.ramMB,
      storageGB: server.storageGB,
      currentPlanId: currentPlan.id,
      currentPlanSlug: currentPlan.slug,
      currentPlanName: currentPlan.name,
      currentBillingCycle: server.subscription.billingCycle,
      operatingSystemId: server.operatingSystem.id,
    },
    options,
  };
}

export async function getCustomerServerUpgradeQuote(params: {
  userId: string;
  serverId: string;
  targetPlanId?: string;
  targetPlanSlug?: string;
  billingCycle?: BillingCycle;
}) {
  const prisma = getPrismaClient();
  const server = await loadOwnedServerForUpgrade(params);
  const currentPlan = server.subscription.plan;

  if (server.status !== ServerStatus.ACTIVE) {
    throw new AppError(
      `Server status "${server.status}" is not eligible for upgrade`,
      409,
      'SERVER_NOT_ELIGIBLE_FOR_UPGRADE',
    );
  }

  if (server.subscription.status !== SubscriptionStatus.ACTIVE) {
    throw new AppError(
      `Subscription status "${server.subscription.status}" is not eligible for upgrade`,
      409,
      'SUBSCRIPTION_NOT_ELIGIBLE_FOR_UPGRADE',
    );
  }

  const targetPlan = await prisma.plan.findFirst({
    where: {
      ...(params.targetPlanId ? { id: params.targetPlanId } : {}),
      ...(params.targetPlanSlug ? { slug: params.targetPlanSlug } : {}),
    },
    include: {
      prices: { where: { isActive: true, currency: 'INR' } },
      operatingSystems: {
        where: { operatingSystemId: server.operatingSystemId },
        include: { operatingSystem: true },
      },
    },
  });

  if (!targetPlan || !targetPlan.isActive) {
    throw new AppError('Target VPS plan is unavailable', 404, 'PLAN_NOT_FOUND');
  }

  if (targetPlan.id === currentPlan.id) {
    throw new AppError(
      'Server is already on the selected plan',
      400,
      'SAME_PLAN_SELECTED',
    );
  }

  if (
    targetPlan.availabilityStatus === PlanAvailabilityStatus.OUT_OF_STOCK ||
    targetPlan.availabilityStatus === PlanAvailabilityStatus.COMING_SOON
  ) {
    throw new AppError(
      'Target VPS plan is not currently available',
      409,
      'PLAN_UNAVAILABLE',
    );
  }

  if (targetPlan.productType !== currentPlan.productType) {
    throw new AppError(
      'Cross-product-type upgrades between Linux and Windows are not supported',
      400,
      'INCOMPATIBLE_PRODUCT_TYPE',
    );
  }

  const osCompat = targetPlan.operatingSystems[0];
  if (!osCompat || !osCompat.operatingSystem.isActive) {
    throw new AppError(
      'Current server operating system is not compatible with the target plan',
      400,
      'INCOMPATIBLE_OPERATING_SYSTEM',
    );
  }

  if (
    !isStrictHardwareUpgrade({
      currentCpu: server.cpuCores,
      currentRam: server.ramMB,
      currentStorage: server.storageGB,
      targetCpu: targetPlan.cpuCores,
      targetRam: targetPlan.ramMB,
      targetStorage: targetPlan.storageGB,
    })
  ) {
    throw new AppError(
      'Target plan must strictly upgrade resources without downgrading CPU, RAM, or storage',
      400,
      'DOWNGRADE_NOT_ALLOWED',
    );
  }

  const chosenCycle = params.billingCycle ?? server.subscription.billingCycle;
  const activePrice = targetPlan.prices.find((p) => p.billingCycle === chosenCycle);
  if (!activePrice) {
    throw new AppError(
      `Billing cycle ${chosenCycle} is not supported for target plan`,
      400,
      'UNSUPPORTED_BILLING_CYCLE',
    );
  }

  const months = BILLING_CYCLE_MONTHS[chosenCycle];
  const osModifierPaise = osCompat.operatingSystem.priceModifierPaise * months;
  const discountPaise = Math.min(activePrice.discountPaise, activePrice.amountPaise);
  const subtotalPaise = activePrice.amountPaise + osModifierPaise;
  const taxablePaise = subtotalPaise - discountPaise;
  const taxRateBps = env.DEFAULT_TAX_RATE_BPS;
  const taxPaise = computeTaxPaise(taxablePaise, taxRateBps);
  const totalCyclePaise = taxablePaise + taxPaise;

  return {
    eligible: true,
    serverId: server.id,
    hostname: server.hostname,
    currentPlan: {
      id: currentPlan.id,
      name: currentPlan.name,
      slug: currentPlan.slug,
      billingCycle: server.subscription.billingCycle,
    },
    targetPlan: {
      id: targetPlan.id,
      name: targetPlan.name,
      slug: targetPlan.slug,
      productType: targetPlan.productType,
      specs: {
        cpuCores: targetPlan.cpuCores,
        ramMB: targetPlan.ramMB,
        storageGB: targetPlan.storageGB,
        storageType: targetPlan.storageType,
        bandwidthLimitGB: targetPlan.bandwidthLimitGB,
        networkSpeedMbps: targetPlan.networkSpeedMbps,
        ipv4Count: targetPlan.ipv4Count,
      },
    },
    authoritativeCyclePricing: {
      billingCycle: chosenCycle,
      billingCycleLabel: BILLING_CYCLE_LABELS[chosenCycle],
      months,
      currency: 'INR',
      baseAmountPaise: activePrice.amountPaise,
      osModifierPaise,
      discountPaise,
      taxRateBps,
      taxPaise,
      totalCyclePaise,
    },
    prorationAvailable: false,
    proratedQuote: null,
    prorationPolicyStatus: 'PRORATION_POLICY_NOT_DEFINED',
    prorationPolicyNote: UPGRADE_PRORATION_POLICY_NOTE,
  };
}
