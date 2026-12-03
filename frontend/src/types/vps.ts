export type VpsCategory = "linux" | "windows";

export type BillingCycle = "monthly";

export type OsAvailabilityStatus = "Proposed" | "Confirmation Required";

export interface OperatingSystemOption {
  id: string;
  name: string;
  family: VpsCategory;
  versions: string[];
  status: OsAvailabilityStatus;
  note: string;
}

export interface VpsPlan {
  id: string;
  slug: string;
  name: string;
  category: VpsCategory;
  tagline: string;
  monthlyPriceInr: number;
  vcpu: number;
  ramGb: number;
  storageGb: number;
  storageType: string;
  bandwidthTb: number;
  networkSpeed: string;
  supportedOsIds: string[];
  availability: string;
  popular?: boolean;
  recommendedFor: string;
  isSampleData: true;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  category: "general" | "linux" | "windows";
}

export interface NavItem {
  label: string;
  href: string;
}

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export type ToastVariant = "info" | "success" | "warning" | "error";

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
}

export type BillingCycleCode = "MONTHLY" | "QUARTERLY" | "HALF_YEARLY" | "YEARLY";
export type ProductType = "LINUX" | "WINDOWS";
export type StorageType = "NVME" | "SSD" | "HDD";
export type PlanAvailabilityStatus =
  | "AVAILABLE"
  | "LIMITED"
  | "OUT_OF_STOCK"
  | "COMING_SOON";
export type OrderStatus =
  | "PENDING_PAYMENT"
  | "PAID"
  | "AWAITING_PROVISIONING"
  | "PROVISIONING"
  | "ACTIVE"
  | "FULFILLED"
  | "FAILED"
  | "CANCELLED"
  | "REFUNDED";

export type PaymentStatus =
  | "CREATED"
  | "PENDING"
  | "AUTHORIZED"
  | "CAPTURED"
  | "FAILED"
  | "PARTIALLY_REFUNDED"
  | "REFUNDED";

export type ServerStatus =
  | "PENDING"
  | "PROVISIONING"
  | "ACTIVE"
  | "SUSPENDED"
  | "TERMINATED"
  | "FAILED"
  | "UNKNOWN";

export type SubscriptionStatus =
  | "PENDING"
  | "ACTIVE"
  | "EXPIRED"
  | "SUSPENDED"
  | "CANCELLED";

export type ConnectionProtocol = "SSH" | "RDP";
export type VpsAuthenticationMethod = "PASSWORD" | "SSH_KEY" | "PASSWORD_AND_SSH_KEY";

export interface ApiPlanPrice {
  billingCycle: BillingCycleCode;
  label: string;
  months: number;
  amountPaise: number;
  discountPaise: number;
  netAmountPaise: number;
  effectiveMonthlyPaise: number;
  currency: string;
}

export interface ApiOperatingSystem {
  id: string;
  name: string;
  slug: string;
  version: string;
  family: string;
  architecture: string;
  requiresLicense: boolean;
  priceModifierPaise: number;
}

export interface ApiPlan {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  productType: ProductType;
  cpuCores: number;
  ramMB: number;
  storageGB: number;
  storageType: StorageType;
  bandwidthLimitGB: number;
  networkSpeedMbps: number;
  ipv4Count: number;
  features: string[];
  isActive: boolean;
  isFeatured: boolean;
  availabilityStatus: PlanAvailabilityStatus;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
  prices: ApiPlanPrice[];
  operatingSystems: ApiOperatingSystem[];
}

export interface ApiPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiOrderQuote {
  planId: string;
  planSlug: string;
  planName: string;
  productType: ProductType;
  operatingSystemId: string;
  operatingSystemName: string;
  operatingSystemVersion: string;
  requiresLicense: boolean;
  billingCycle: BillingCycleCode;
  billingCycleLabel: string;
  months: number;
  quantity: number;
  hostname: string | null;
  currency: string;
  unitBasePaise: number;
  unitOsModifierPaise: number;
  unitDiscountPaise: number;
  subtotalPaise: number;
  discountPaise: number;
  taxRateBps: number;
  taxPaise: number;
  totalPaise: number;
  effectiveMonthlyPaise: number;
  hardwareSpecs: {
    cpuCores: number;
    ramMB: number;
    storageGB: number;
    storageType: StorageType;
    bandwidthLimitGB: number;
    networkSpeedMbps: number;
    ipv4Count: number;
  };
}

export interface ApiOrderItem {
  id: string;
  planId: string;
  operatingSystemId: string;
  billingCycle: BillingCycleCode;
  hostname: string | null;
  quantity: number;
  unitPricePaise: number;
  osPricePaise: number;
  discountPaise: number;
  totalPricePaise: number;
  planSnapshot: {
    id?: string;
    name?: string;
    slug?: string;
    productType?: ProductType;
    cpuCores?: number;
    ramMB?: number;
    storageGB?: number;
    storageType?: StorageType;
    bandwidthLimitGB?: number;
    networkSpeedMbps?: number;
    ipv4Count?: number;
  };
  operatingSystemSnapshot: {
    id?: string;
    name?: string;
    slug?: string;
    version?: string;
    family?: string;
    architecture?: string;
    requiresLicense?: boolean;
  };
}

export interface ApiOrderPaymentSummary {
  id: string;
  status: PaymentStatus;
  amountPaise: number;
  verifiedAmountPaise: number | null;
  paymentMethod: string | null;
  capturedAt: string | null;
  createdAt: string;
}

export interface ApiOrder {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  subtotalPaise: number;
  taxPaise: number;
  taxRateBps: number;
  discountPaise: number;
  totalPaise: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  items: ApiOrderItem[];
  paymentStatus?: string;
  payments?: ApiOrderPaymentSummary[];
  provisioningProgress?: {
    orderStatus: OrderStatus;
    totalUnits: number;
    provisionedServers: number;
    activeServers: number;
    pendingUnits: number;
  };
  provisioning?: {
    totalUnits: number;
    provisionedServers: number;
    activeServers: number;
    pendingUnits: number;
  };
}

export interface CustomerPaymentDto {
  id: string;
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  provider: string;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  receipt: string | null;
  amountPaise: number;
  verifiedAmountPaise: number | null;
  currency: string;
  status: PaymentStatus;
  paymentMethod: string | null;
  failureCode: string | null;
  failureReason: string | null;
  needsReconciliation: boolean;
  authorizedAt: string | null;
  verifiedAt: string | null;
  capturedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePaymentOrderDto {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  razorpayOrderId: string;
  amount: number;
  currency: string;
  keyId: string;
  status: PaymentStatus;
  receipt: string | null;
  reused: boolean;
}

export interface VerifyPaymentResultDto {
  verified: boolean;
  reconciliationRequired: boolean;
  outcome: string;
  payment?: CustomerPaymentDto;
}

export interface CustomerServerDto {
  id: string;
  displayName: string;
  hostname: string;
  productType: ProductType;
  region: string | null;
  status: ServerStatus;
  provisioningStatus: OrderStatus;
  plan: {
    id: string;
    name: string;
    slug: string;
    productType: ProductType;
  };
  operatingSystem: {
    id: string;
    name: string;
    slug: string;
    version: string;
    family: string;
    architecture: string;
    requiresLicense: boolean;
  };
  specs: {
    cpuCores: number;
    ramMB: number;
    storageGB: number;
    storageType: StorageType;
    bandwidthLimitGB: number;
    networkSpeedMbps: number;
  };
  network: {
    ipv4Address: string | null;
    ipv6Address: string | null;
    additionalIpv4Addresses: string[];
    additionalIpv6Addresses: string[];
    connectionPort: number;
    connectionProtocol: ConnectionProtocol;
    authenticationMethod: VpsAuthenticationMethod;
  };
  credentialStatus: {
    configured: boolean;
    authenticationMethod: VpsAuthenticationMethod;
    isOneTime: boolean;
    canReveal: boolean;
    revealedAt: string | null;
    expiresAt: string | null;
    rotatedAt: string | null;
    sshPublicKey: string | null;
  };
  activationDate: string | null;
  suspendedAt: string | null;
  terminatedAt: string | null;
  subscriptionExpiryDate: string | null;
  subscription: {
    id: string;
    status: SubscriptionStatus;
    billingCycle: BillingCycleCode;
    renewalPricePaise: number;
    currency: string;
    startDate: string | null;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    nextRenewalDate: string | null;
  };
  order: {
    id: string;
    orderNumber: string;
    status: OrderStatus;
  };
  createdAt: string;
  updatedAt: string;
}

export interface RevealedServerCredentialDto {
  serverId: string;
  hostname: string;
  ipv4Address: string | null;
  ipv6Address: string | null;
  connectionProtocol: ConnectionProtocol;
  connectionPort: number;
  authenticationMethod: VpsAuthenticationMethod;
  username: string | null;
  initialPassword: string | null;
  sshPublicKey: string | null;
  revealedAt: string;
  oneTimeRevealConsumed: boolean;
  securityNotice: string;
}

export interface CustomerDashboardSummaryDto {
  account: {
    id: string;
    fullName: string;
    email: string;
    phoneNumber: string | null;
    companyName: string | null;
    status: string;
    emailVerified: boolean;
    lastLoginAt: string | null;
    createdAt: string;
  };
  servers: {
    total: number;
    active: number;
    suspended: number;
    pendingOrProvisioning: number;
    terminated: number;
    expired: number;
  };
  subscriptions: {
    total: number;
    active: number;
    upcomingExpirationsCount: number;
    upcomingExpirations: Array<{
      id: string;
      billingCycle: BillingCycleCode;
      renewalPricePaise: number;
      currency: string;
      expiryDate: string | null;
      plan: { id: string; name: string; slug: string; productType: ProductType };
      server: { id: string; hostname: string; status: ServerStatus } | null;
    }>;
  };
  orders: {
    total: number;
    pendingPayment: number;
    awaitingProvisioning: number;
    completed: number;
    cancelled: number;
  };
  payments: {
    currency: string;
    totalCapturedAmountPaise: number;
    capturedPaymentsCount: number;
  };
  recentOrders: Array<{
    id: string;
    orderNumber: string;
    status: OrderStatus;
    totalPaise: number;
    currency: string;
    billingCycle: BillingCycleCode | null;
    planName: string | null;
    productType: ProductType | null;
    createdAt: string;
  }>;
  recentPayments: Array<{
    id: string;
    orderId: string;
    orderNumber: string;
    transactionReference: string;
    amountPaise: number;
    currency: string;
    status: PaymentStatus;
    paymentMethod: string | null;
    capturedAt: string | null;
    createdAt: string;
  }>;
  recentInvoices: Array<{
    id: string;
    invoiceNumber: string;
    orderId: string;
    orderNumber: string;
    status: string;
    totalPaise: number;
    currency: string;
    issuedAt: string | null;
    createdAt: string;
  }>;
  recentActivity: CustomerActivityDto[];
}

export interface CustomerSubscriptionDto {
  id: string;
  billingCycle: BillingCycleCode;
  renewalPricePaise: number;
  currency: string;
  status: SubscriptionStatus;
  startDate: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  nextRenewalDate: string | null;
  cancelledAt: string | null;
  remainingDays: number | null;
  renewalEligible: boolean;
  plan: {
    id: string;
    name: string;
    slug: string;
    productType: ProductType;
    cpuCores: number;
    ramMB: number;
    storageGB: number;
    storageType: StorageType;
  };
  server: {
    id: string;
    hostname: string;
    status: ServerStatus;
    region: string | null;
    ipv4Address: string | null;
    provisionedAt: string | null;
  } | null;
  order?: {
    id: string;
    orderNumber: string;
    status: OrderStatus;
  };
  createdAt: string;
}

export interface CustomerInvoiceDto {
  id: string;
  invoiceNumber: string;
  status: string;
  isTaxInvoice: boolean;
  legalNotice: string;
  subtotalPaise: number;
  taxPaise: number;
  discountPaise: number;
  totalPaise: number;
  currency: string;
  issuedAt: string | null;
  createdAt: string;
  order: {
    id: string;
    orderNumber: string;
    status: OrderStatus;
  };
}

export interface CustomerProfileDto {
  id: string;
  fullName: string;
  email: string;
  phoneNumber: string | null;
  companyName: string | null;
  role: "CUSTOMER";
  status: string;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface CustomerSessionDto {
  id: string;
  isCurrent: boolean;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  lastAuthAt: string;
  lastUsedAt: string;
  expiresAt: string;
}

export interface CustomerActivityDto {
  id: string;
  action: string;
  description: string;
  resourceType: string;
  resourceId: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface UpgradeOptionsDto {
  eligible: boolean;
  ineligibleReason?: string;
  prorationAvailable: boolean;
  prorationPolicyStatus: string;
  prorationPolicyNote: string;
  currentServer: {
    id: string;
    hostname: string;
    status: ServerStatus;
    productType: ProductType;
    cpuCores: number;
    ramMB: number;
    storageGB: number;
    currentPlanId: string;
    currentPlanSlug: string;
    currentPlanName: string;
    currentBillingCycle: BillingCycleCode;
    operatingSystemId: string;
  };
  options: Array<{
    planId: string;
    name: string;
    slug: string;
    cpuCores: number;
    ramMB: number;
    storageGB: number;
    storageType: StorageType;
    bandwidthLimitGB: number;
    networkSpeedMbps: number;
    prices: ApiPlanPrice[];
  }>;
}

export interface UpgradeQuoteDto {
  prorationAvailable: boolean;
  prorationPolicyStatus: string;
  prorationPolicyNote: string;
  billingCycle: BillingCycleCode;
  billingCycleLabel: string;
  targetPlan: { id: string; name: string; slug: string };
  cycleBasePaise: number;
  cycleOsModifierPaise: number;
  cycleDiscountPaise: number;
  taxRateBps: number;
  taxPaise: number;
  cycleTotalPaise: number;
  currency: string;
}

export interface AdminDashboardSummaryDto {
  currency: string;
  period: { startDate: string; endDate: string };
  totals: {
    totalCustomers: number;
    activeCustomers: number;
    totalOrders: number;
    pendingPaymentOrders: number;
    ordersAwaitingProvisioning: number;
    cancelledOrders: number;
    totalServers: number;
    activeServers: number;
    suspendedServers: number;
    expiredServers: number;
    capturedRevenuePaise: number;
    capturedPaymentCount: number;
    pendingPaymentAmountPaise: number;
    pendingPaymentAttemptCount: number;
    failedPaymentCount: number;
    activeLinuxPlans: number;
    activeWindowsPlans: number;
  };
  periodStats: {
    newCustomers: number;
    ordersCount: number;
    pendingPaymentOrders: number;
    ordersAwaitingProvisioning: number;
    cancelledOrders: number;
    capturedRevenuePaise: number;
    capturedPaymentCount: number;
    pendingPaymentAmountPaise: number;
    failedPaymentCount: number;
  };
  recentOrders: Array<{
    id: string;
    orderNumber: string;
    status: OrderStatus;
    totalPaise: number;
    currency: string;
    createdAt: string;
    customer: { id: string; fullName: string; email: string };
  }>;
  recentPayments: Array<{
    id: string;
    providerOrderId: string;
    providerPaymentId: string | null;
    amountPaise: number;
    verifiedAmountPaise: number | null;
    currency: string;
    status: PaymentStatus;
    capturedAt: string | null;
    createdAt: string;
    order: { id: string; orderNumber: string };
    customer: { id: string; fullName: string; email: string };
  }>;
  recentAdminActivity: AdminAuditLogDto[];
}

export interface AdminProvisioningSummaryDto {
  awaitingProvisioningOrders: number;
  inProgressOrders: number;
  failedProvisioningOrders: number;
  pendingUnitsCount: number;
  provisionedTodayCount: number;
  totalProvisionedServers: number;
}

export interface AdminProvisioningOrderDto {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  subtotalPaise: number;
  taxPaise: number;
  discountPaise: number;
  totalPaise: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  customer: { id: string; fullName: string; email: string; status: string };
  payment: {
    id: string;
    providerOrderId: string;
    providerPaymentId: string | null;
    amountPaise: number;
    currency: string;
    status: PaymentStatus;
    capturedAt: string | null;
  } | null;
  invoice: {
    id: string;
    invoiceNumber: string;
    status: string;
    totalPaise: number;
    issuedAt: string | null;
  } | null;
  provisioning: {
    isEligible: boolean;
    ineligibilityReason: string | null;
    totalUnits: number;
    provisionedUnits: number;
    remainingUnits: number;
    latestAttempt: {
      id: string;
      attemptNumber: number;
      outcome: string;
      failureCode: string | null;
      failureReason: string | null;
      notes: string | null;
      startedAt: string;
      completedAt: string | null;
    } | null;
  };
  items: Array<{
    id: string;
    billingCycle: BillingCycleCode;
    requestedHostname: string | null;
    quantity: number;
    unitPricePaise: number;
    osPricePaise: number;
    discountPaise: number;
    totalPricePaise: number;
    plan: {
      id: string;
      name: string;
      slug: string;
      productType: ProductType;
      cpuCores: number;
      ramMB: number;
      storageGB: number;
      storageType: StorageType;
      bandwidthLimitGB: number;
      networkSpeedMbps: number;
    };
    operatingSystem: {
      id: string;
      name: string;
      slug: string;
      version: string;
      family: string;
      architecture: string;
    };
    units: Array<{
      unitIndex: number;
      isProvisioned: boolean;
      subscriptionId: string | null;
      subscriptionStatus: SubscriptionStatus | null;
      server: {
        id: string;
        hostname: string;
        displayName: string | null;
        region: string | null;
        ipv4Address: string | null;
        status: ServerStatus;
        provisionedAt: string | null;
      } | null;
    }>;
  }>;
  provisioningAttempts?: Array<{
    id: string;
    attemptNumber: number;
    outcome: string;
    failureCode: string | null;
    failureReason: string | null;
    notes: string | null;
    startedAt: string;
    completedAt: string | null;
  }>;
}

export interface AdminServerDto {
  id: string;
  displayName: string;
  hostname: string;
  region: string | null;
  productType: ProductType;
  status: ServerStatus;
  monitoringStatus: string;
  specs: {
    cpuCores: number;
    ramMB: number;
    storageGB: number;
    storageType: StorageType;
    bandwidthLimitGB: number;
    networkSpeedMbps: number;
  };
  network: {
    ipv4Address: string | null;
    ipv6Address: string | null;
    additionalIpv4Addresses: string[];
    additionalIpv6Addresses: string[];
    connectionPort: number;
    connectionProtocol: ConnectionProtocol;
    authenticationMethod: VpsAuthenticationMethod;
  };
  providerServerId: string | null;
  internalNotes: string | null;
  providerCostPaise: number | null;
  credentialSummary: {
    configured: boolean;
    authenticationMethod: VpsAuthenticationMethod;
    sshPublicKey: string | null;
    isOneTime: boolean;
    hasUnrevealedPassword: boolean;
    revealedAt: string | null;
    revealCount: number;
    expiresAt: string | null;
    rotatedAt: string | null;
  };
  customer: { id: string; fullName: string; email: string; status: string };
  operatingSystem: {
    id: string;
    name: string;
    slug: string;
    version: string;
    family: string;
    architecture: string;
  };
  provider: { id: string; name: string; providerType: string; isActive: boolean } | null;
  plan: { id: string; name: string; slug: string; productType: ProductType };
  order: { id: string; orderNumber: string; status: OrderStatus };
  subscription: {
    id: string;
    status: SubscriptionStatus;
    billingCycle: BillingCycleCode;
    renewalPricePaise: number;
    currency: string;
    startDate: string | null;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    nextRenewalDate: string | null;
  };
  provisionedAt: string | null;
  suspendedAt: string | null;
  terminatedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  statusHistory?: Array<{
    id: string;
    previousStatus: ServerStatus;
    newStatus: ServerStatus;
    reason: string;
    infrastructureConfirmed: boolean;
    createdAt: string;
    actor: { id: string; fullName: string; email: string } | null;
  }>;
}

export interface AdminProviderDto {
  id: string;
  name: string;
  websiteUrl: string | null;
  providerType: string;
  description: string | null;
  supportedProductTypes: ProductType[];
  availableRegions: string[];
  contactEmail: string | null;
  contactPhone: string | null;
  accountReference: string | null;
  internalNotes: string | null;
  isActive: boolean;
  associatedServerCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCustomerDto {
  id: string;
  fullName: string;
  email: string;
  role: string;
  status: string;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  counts: {
    orders: number;
    payments: number;
    servers: number;
    subscriptions: number;
  };
}

export interface AdminAuditLogDto {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string;
  requestId: string | null;
  sanitizedMetadata: Record<string, unknown> | null;
  ipAddress?: string | null;
  createdAt: string;
  actor: { id: string; fullName: string; email: string } | null;
}

export interface AdminSettingsDto {
  businessDisplayName: string | null;
  publicContactEmail: string | null;
  publicContactPhone: string | null;
  businessAddress: string | null;
  defaultDisplayTimezone: string | null;
  publicWebsiteUrl: string | null;
  updatedAt?: string;
}
