import 'dotenv/config';
import {
  BillingCycle,
  OsFamily,
  PlanAvailabilityStatus,
  PrismaClient,
  ProductType,
  StorageType,
} from '@prisma/client';
import { createDatabaseAdapter } from '../src/config/database.js';

interface SeedOsInput {
  slug: string;
  name: string;
  version: string;
  family: OsFamily;
  architecture: string;
  requiresLicense: boolean;
  priceModifierPaise: number;
  isActive: boolean;
}

interface SeedPlanInput {
  slug: string;
  name: string;
  description: string;
  productType: ProductType;
  cpuCores: number;
  ramMB: number;
  storageGB: number;
  storageType: StorageType;
  bandwidthLimitGB: number;
  networkSpeedMbps: number;
  ipv4Count: number;
  features: string[];
  isFeatured: boolean;
  availabilityStatus: PlanAvailabilityStatus;
  displayOrder: number;
  monthlyPricePaise: number;
  osSlugs: string[];
}

const PROPOSED_OPERATING_SYSTEMS: SeedOsInput[] = [
  {
    slug: 'ubuntu-24-04-lts',
    name: 'Ubuntu',
    version: '24.04 LTS (Sample)',
    family: OsFamily.LINUX,
    architecture: 'x86_64',
    requiresLicense: false,
    priceModifierPaise: 0,
    isActive: true,
  },
  {
    slug: 'ubuntu-22-04-lts',
    name: 'Ubuntu',
    version: '22.04 LTS (Sample)',
    family: OsFamily.LINUX,
    architecture: 'x86_64',
    requiresLicense: false,
    priceModifierPaise: 0,
    isActive: true,
  },
  {
    slug: 'debian-12',
    name: 'Debian',
    version: '12 Bookworm (Sample)',
    family: OsFamily.LINUX,
    architecture: 'x86_64',
    requiresLicense: false,
    priceModifierPaise: 0,
    isActive: true,
  },
  {
    slug: 'almalinux-9',
    name: 'AlmaLinux',
    version: '9.x (Sample)',
    family: OsFamily.LINUX,
    architecture: 'x86_64',
    requiresLicense: false,
    priceModifierPaise: 0,
    isActive: true,
  },
  {
    slug: 'rocky-linux-9',
    name: 'Rocky Linux',
    version: '9.x (Sample)',
    family: OsFamily.LINUX,
    architecture: 'x86_64',
    requiresLicense: false,
    priceModifierPaise: 0,
    isActive: true,
  },
  {
    slug: 'centos-stream-9',
    name: 'CentOS Stream',
    version: '9 Stream (Sample)',
    family: OsFamily.LINUX,
    architecture: 'x86_64',
    requiresLicense: false,
    priceModifierPaise: 0,
    isActive: true,
  },
  {
    slug: 'windows-server-2022',
    name: 'Windows Server',
    version: '2022 (License Confirmation Required)',
    family: OsFamily.WINDOWS,
    architecture: 'x86_64',
    requiresLicense: true,
    priceModifierPaise: 0,
    isActive: true,
  },
];

const LINUX_OS_SLUGS = [
  'ubuntu-24-04-lts',
  'ubuntu-22-04-lts',
  'debian-12',
  'almalinux-9',
  'rocky-linux-9',
  'centos-stream-9',
];

const WINDOWS_OS_SLUGS = ['windows-server-2022'];

const SAMPLE_PLANS: SeedPlanInput[] = [
  {
    slug: 'rb-linux-starter',
    name: 'RB-Linux Starter',
    description:
      '[SAMPLE DATA - DEV ONLY] Entry compute for lightweight sites, APIs, and staging environments.',
    productType: ProductType.LINUX,
    cpuCores: 1,
    ramMB: 2048,
    storageGB: 30,
    storageType: StorageType.NVME,
    bandwidthLimitGB: 1000,
    networkSpeedMbps: 1000,
    ipv4Count: 1,
    features: ['Full Root SSH Access', '1 Dedicated IPv4', 'NVMe SSD Storage', 'Manual Provisioning'],
    isFeatured: false,
    availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
    displayOrder: 1,
    monthlyPricePaise: 49900,
    osSlugs: LINUX_OS_SLUGS,
  },
  {
    slug: 'rb-linux-developer',
    name: 'RB-Linux Developer',
    description:
      '[SAMPLE DATA - DEV ONLY] Balanced vCPU and memory for web applications and container stacks.',
    productType: ProductType.LINUX,
    cpuCores: 2,
    ramMB: 4096,
    storageGB: 60,
    storageType: StorageType.NVME,
    bandwidthLimitGB: 2000,
    networkSpeedMbps: 1000,
    ipv4Count: 1,
    features: ['Full Root SSH Access', '1 Dedicated IPv4', 'NVMe SSD Storage', 'Manual Provisioning'],
    isFeatured: true,
    availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
    displayOrder: 2,
    monthlyPricePaise: 99900,
    osSlugs: LINUX_OS_SLUGS,
  },
  {
    slug: 'rb-linux-business',
    name: 'RB-Linux Business',
    description:
      '[SAMPLE DATA - DEV ONLY] Expanded capacity for multi-service hosting and database workloads.',
    productType: ProductType.LINUX,
    cpuCores: 4,
    ramMB: 8192,
    storageGB: 120,
    storageType: StorageType.NVME,
    bandwidthLimitGB: 4000,
    networkSpeedMbps: 1000,
    ipv4Count: 1,
    features: ['Full Root SSH Access', '1 Dedicated IPv4', 'NVMe SSD Storage', 'Manual Provisioning'],
    isFeatured: false,
    availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
    displayOrder: 3,
    monthlyPricePaise: 189900,
    osSlugs: LINUX_OS_SLUGS,
  },
  {
    slug: 'rb-linux-scale',
    name: 'RB-Linux Scale',
    description:
      '[SAMPLE DATA - DEV ONLY] High-resource Linux instance for demanding compute and traffic.',
    productType: ProductType.LINUX,
    cpuCores: 8,
    ramMB: 16384,
    storageGB: 240,
    storageType: StorageType.NVME,
    bandwidthLimitGB: 6000,
    networkSpeedMbps: 1000,
    ipv4Count: 1,
    features: ['Full Root SSH Access', '1 Dedicated IPv4', 'NVMe SSD Storage', 'Manual Provisioning'],
    isFeatured: false,
    availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
    displayOrder: 4,
    monthlyPricePaise: 349900,
    osSlugs: LINUX_OS_SLUGS,
  },
  {
    slug: 'rb-win-standard',
    name: 'RB-Win Standard',
    description:
      '[SAMPLE DATA - DEV ONLY] Essential Windows environment for compatible RDP and .NET tools.',
    productType: ProductType.WINDOWS,
    cpuCores: 2,
    ramMB: 4096,
    storageGB: 60,
    storageType: StorageType.NVME,
    bandwidthLimitGB: 2000,
    networkSpeedMbps: 1000,
    ipv4Count: 1,
    features: ['Remote Desktop (RDP)', '1 Dedicated IPv4', 'NVMe SSD Storage', 'Manual Provisioning'],
    isFeatured: false,
    availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
    displayOrder: 5,
    monthlyPricePaise: 129900,
    osSlugs: WINDOWS_OS_SLUGS,
  },
  {
    slug: 'rb-win-business',
    name: 'RB-Win Business',
    description:
      '[SAMPLE DATA - DEV ONLY] Additional memory and compute for Windows business applications.',
    productType: ProductType.WINDOWS,
    cpuCores: 4,
    ramMB: 8192,
    storageGB: 120,
    storageType: StorageType.NVME,
    bandwidthLimitGB: 4000,
    networkSpeedMbps: 1000,
    ipv4Count: 1,
    features: ['Remote Desktop (RDP)', '1 Dedicated IPv4', 'NVMe SSD Storage', 'Manual Provisioning'],
    isFeatured: true,
    availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
    displayOrder: 6,
    monthlyPricePaise: 239900,
    osSlugs: WINDOWS_OS_SLUGS,
  },
  {
    slug: 'rb-win-enterprise',
    name: 'RB-Win Enterprise',
    description:
      '[SAMPLE DATA - DEV ONLY] High-memory Windows VPS tier for heavier remote and server workloads.',
    productType: ProductType.WINDOWS,
    cpuCores: 8,
    ramMB: 16384,
    storageGB: 240,
    storageType: StorageType.NVME,
    bandwidthLimitGB: 6000,
    networkSpeedMbps: 1000,
    ipv4Count: 1,
    features: ['Remote Desktop (RDP)', '1 Dedicated IPv4', 'NVMe SSD Storage', 'Manual Provisioning'],
    isFeatured: false,
    availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
    displayOrder: 7,
    monthlyPricePaise: 429900,
    osSlugs: WINDOWS_OS_SLUGS,
  },
];

// Explicit non-discounted cycle multipliers (do not assume automatic multi-month discounts).
const CYCLE_MONTHS: ReadonlyArray<{ cycle: BillingCycle; months: number }> = [
  { cycle: BillingCycle.MONTHLY, months: 1 },
  { cycle: BillingCycle.QUARTERLY, months: 3 },
  { cycle: BillingCycle.HALF_YEARLY, months: 6 },
  { cycle: BillingCycle.YEARLY, months: 12 },
];

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run development sample seed in NODE_ENV=production.');
  }

  const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('MIGRATION_DATABASE_URL or DATABASE_URL must be set to seed the database.');
  }

  const { pool, adapter } = createDatabaseAdapter(connectionString);
  const prisma = new PrismaClient({ adapter });

  try {
    const osMap = new Map<string, string>();

    for (const os of PROPOSED_OPERATING_SYSTEMS) {
      const record = await prisma.operatingSystem.upsert({
        where: { slug: os.slug },
        update: {
          name: os.name,
          version: os.version,
          family: os.family,
          architecture: os.architecture,
          requiresLicense: os.requiresLicense,
          priceModifierPaise: os.priceModifierPaise,
          isActive: os.isActive,
        },
        create: os,
      });
      osMap.set(os.slug, record.id);
    }

    for (const planInput of SAMPLE_PLANS) {
      const plan = await prisma.plan.upsert({
        where: { slug: planInput.slug },
        update: {
          name: planInput.name,
          description: planInput.description,
          productType: planInput.productType,
          cpuCores: planInput.cpuCores,
          ramMB: planInput.ramMB,
          storageGB: planInput.storageGB,
          storageType: planInput.storageType,
          bandwidthLimitGB: planInput.bandwidthLimitGB,
          networkSpeedMbps: planInput.networkSpeedMbps,
          ipv4Count: planInput.ipv4Count,
          features: planInput.features,
          isFeatured: planInput.isFeatured,
          availabilityStatus: planInput.availabilityStatus,
          displayOrder: planInput.displayOrder,
          isActive: true,
        },
        create: {
          slug: planInput.slug,
          name: planInput.name,
          description: planInput.description,
          productType: planInput.productType,
          cpuCores: planInput.cpuCores,
          ramMB: planInput.ramMB,
          storageGB: planInput.storageGB,
          storageType: planInput.storageType,
          bandwidthLimitGB: planInput.bandwidthLimitGB,
          networkSpeedMbps: planInput.networkSpeedMbps,
          ipv4Count: planInput.ipv4Count,
          features: planInput.features,
          isFeatured: planInput.isFeatured,
          availabilityStatus: planInput.availabilityStatus,
          displayOrder: planInput.displayOrder,
          isActive: true,
        },
      });

      for (const { cycle, months } of CYCLE_MONTHS) {
        await prisma.planPrice.upsert({
          where: {
            planId_billingCycle_currency: {
              planId: plan.id,
              billingCycle: cycle,
              currency: 'INR',
            },
          },
          update: {
            amountPaise: planInput.monthlyPricePaise * months,
            discountPaise: 0,
            isActive: true,
          },
          create: {
            planId: plan.id,
            billingCycle: cycle,
            amountPaise: planInput.monthlyPricePaise * months,
            discountPaise: 0,
            currency: 'INR',
            isActive: true,
          },
        });
      }

      for (const osSlug of planInput.osSlugs) {
        const osId = osMap.get(osSlug);
        if (!osId) continue;

        await prisma.planOperatingSystem.upsert({
          where: {
            planId_operatingSystemId: {
              planId: plan.id,
              operatingSystemId: osId,
            },
          },
          update: {},
          create: {
            planId: plan.id,
            operatingSystemId: osId,
          },
        });
      }
    }

    console.log(
      `Seeded ${PROPOSED_OPERATING_SYSTEMS.length} operating systems and ${SAMPLE_PLANS.length} sample VPS plans across ${CYCLE_MONTHS.length} billing cycles idempotently.`,
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error('Database seed failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exit(1);
});
