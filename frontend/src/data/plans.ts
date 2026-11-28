import type { BillingCycle, VpsCategory, VpsPlan } from "@/types/vps";

/**
 * DEVELOPMENT-ONLY SAMPLE DATA
 *
 * All plan specifications, INR prices, and availability labels below are
 * placeholder samples created for Phase 2 UI development. They are NOT
 * finalized commercial offerings and will be replaced by backend API data
 * in a later phase.
 */
export const SAMPLE_DATA_NOTICE =
  "Sample Catalog (Development Preview): Plans and INR pricing shown below are illustrative placeholders and will be finalized via backend configuration before launch.";

export const SUPPORTED_BILLING_CYCLES: ReadonlyArray<{
  id: BillingCycle;
  label: string;
  description: string;
}> = [
  {
    id: "monthly",
    label: "Monthly Billing",
    description: "Standard monthly cycle supported in the current sample catalog.",
  },
];

export const vpsPlans: VpsPlan[] = [
  {
    id: "rb-linux-starter",
    slug: "rb-linux-starter",
    name: "RB-Linux Starter",
    category: "linux",
    tagline: "Entry compute for lightweight sites, APIs, and staging environments.",
    monthlyPriceInr: 499,
    vcpu: 1,
    ramGb: 2,
    storageGb: 30,
    storageType: "NVMe SSD",
    bandwidthTb: 1,
    networkSpeed: "Up to 1 Gbps",
    supportedOsIds: ["ubuntu", "debian", "almalinux", "rocky-linux", "centos-stream"],
    availability: "Sample — Manual Provisioning",
    recommendedFor: "Personal projects, testing sandboxes, small static or API workloads.",
    isSampleData: true,
  },
  {
    id: "rb-linux-developer",
    slug: "rb-linux-developer",
    name: "RB-Linux Developer",
    category: "linux",
    tagline: "Balanced vCPU and memory for web applications and container stacks.",
    monthlyPriceInr: 999,
    vcpu: 2,
    ramGb: 4,
    storageGb: 60,
    storageType: "NVMe SSD",
    bandwidthTb: 2,
    networkSpeed: "Up to 1 Gbps",
    supportedOsIds: ["ubuntu", "debian", "almalinux", "rocky-linux", "centos-stream"],
    availability: "Sample — Manual Provisioning",
    popular: true,
    recommendedFor: "Full-stack web apps, Docker workloads, and developer environments.",
    isSampleData: true,
  },
  {
    id: "rb-linux-business",
    slug: "rb-linux-business",
    name: "RB-Linux Business",
    category: "linux",
    tagline: "Expanded capacity for multi-service hosting and database workloads.",
    monthlyPriceInr: 1899,
    vcpu: 4,
    ramGb: 8,
    storageGb: 120,
    storageType: "NVMe SSD",
    bandwidthTb: 4,
    networkSpeed: "Up to 1 Gbps",
    supportedOsIds: ["ubuntu", "debian", "almalinux", "rocky-linux", "centos-stream"],
    availability: "Sample — Manual Provisioning",
    recommendedFor: "Production business applications, databases, and agency deployments.",
    isSampleData: true,
  },
  {
    id: "rb-linux-scale",
    slug: "rb-linux-scale",
    name: "RB-Linux Scale",
    category: "linux",
    tagline: "High-resource Linux instance for demanding compute and traffic.",
    monthlyPriceInr: 3499,
    vcpu: 8,
    ramGb: 16,
    storageGb: 240,
    storageType: "NVMe SSD",
    bandwidthTb: 6,
    networkSpeed: "Up to 1 Gbps",
    supportedOsIds: ["ubuntu", "debian", "almalinux", "rocky-linux", "centos-stream"],
    availability: "Sample — Manual Provisioning",
    recommendedFor: "Resource-intensive services, caching layers, and multi-tenant workloads.",
    isSampleData: true,
  },
  {
    id: "rb-win-standard",
    slug: "rb-win-standard",
    name: "RB-Win Standard",
    category: "windows",
    tagline: "Essential Windows environment for compatible RDP and .NET tools.",
    monthlyPriceInr: 1299,
    vcpu: 2,
    ramGb: 4,
    storageGb: 60,
    storageType: "NVMe SSD",
    bandwidthTb: 2,
    networkSpeed: "Up to 1 Gbps",
    supportedOsIds: ["windows-server"],
    availability: "Sample — Manual Provisioning",
    recommendedFor: "Remote desktop access and lightweight Windows software hosting.",
    isSampleData: true,
  },
  {
    id: "rb-win-business",
    slug: "rb-win-business",
    name: "RB-Win Business",
    category: "windows",
    tagline: "Additional memory and compute for Windows business applications.",
    monthlyPriceInr: 2399,
    vcpu: 4,
    ramGb: 8,
    storageGb: 120,
    storageType: "NVMe SSD",
    bandwidthTb: 4,
    networkSpeed: "Up to 1 Gbps",
    supportedOsIds: ["windows-server"],
    availability: "Sample — Manual Provisioning",
    popular: true,
    recommendedFor: "IIS web hosting, .NET services, and multi-user Windows workflows.",
    isSampleData: true,
  },
  {
    id: "rb-win-enterprise",
    slug: "rb-win-enterprise",
    name: "RB-Win Enterprise",
    category: "windows",
    tagline: "High-memory Windows VPS tier for heavier remote and server workloads.",
    monthlyPriceInr: 4299,
    vcpu: 8,
    ramGb: 16,
    storageGb: 240,
    storageType: "NVMe SSD",
    bandwidthTb: 6,
    networkSpeed: "Up to 1 Gbps",
    supportedOsIds: ["windows-server"],
    availability: "Sample — Manual Provisioning",
    recommendedFor: "Heavy Windows Server applications and concurrent RDP sessions.",
    isSampleData: true,
  },
];

export function getPlansByCategory(category?: VpsCategory): VpsPlan[] {
  if (!category) return vpsPlans;
  return vpsPlans.filter((plan) => plan.category === category);
}

export function getPlanBySlug(slug?: string | null): VpsPlan | undefined {
  if (!slug) return undefined;
  return vpsPlans.find((plan) => plan.slug === slug);
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}
