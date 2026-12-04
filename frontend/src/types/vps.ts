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

export type MonitoringStatus =
  | "NOT_CONFIGURED"
  | "ENABLED"
  | "DISABLED"
  | "UNREACHABLE"
  | "ERROR";

export type MonitoringHealthState =
  | "NOT_CONFIGURED"
  | "WAITING_FOR_FIRST_REPORT"
  | "HEALTHY"
  | "STALE"
  | "UNREACHABLE"
  | "DISABLED"
  | "ERROR";

export type MonitoringAlertType =
  | "CPU_HIGH"
  | "RAM_HIGH"
  | "DISK_HIGH"
  | "BANDWIDTH_HIGH"
  | "SERVER_STALE"
  | "SERVER_UNREACHABLE"
  | "TELEMETRY_ERROR";

export type MonitoringAlertSeverity = "INFO" | "WARNING" | "CRITICAL";

export type MonitoringAlertStatus = "OPEN" | "ACKNOWLEDGED" | "RESOLVED";

export type MonitoringHistoryRange = "1h" | "6h" | "24h" | "7d" | "30d" | "90d";

export type MonitoringMetricResolution = "raw" | "5m" | "1h" | "1d";

export interface CustomerServerMonitoringSummaryBadgeDto {
  isConfigured: boolean;
  isEnabled: boolean;
  monitoringState: MonitoringHealthState;
  latestObservedAt: string | null;
}

export interface CustomerServerDto {
  id: string;
  displayName: string;
  hostname: string;
  productType: ProductType;
  region: string | null;
  status: ServerStatus;
  provisioningStatus: OrderStatus;
  monitoringStatus?: MonitoringStatus;
  monitoringSummary?: CustomerServerMonitoringSummaryBadgeDto;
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
    expired: number;
    pendingOrProvisioning?: number;
    terminated?: number;
  };
  monitoring?: {
    configuredServers: number;
    healthyServers: number;
    staleOrUnreachableServers: number;
    unresolvedAlerts: number;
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

export interface CustomerInvoiceDetailDto extends CustomerInvoiceDto {
  notes?: string | null;
  billingCustomer: {
    fullName?: string;
    email?: string;
    companyName?: string | null;
    phoneNumber?: string | null;
  };
  issuerBusiness: {
    legalName?: string;
    brandName?: string;
    address?: string;
    email?: string;
    gstin?: string | null;
    gstRegistered?: boolean;
  };
  taxRateBps: number | null;
  order: {
    id: string;
    orderNumber: string;
    status: OrderStatus;
    paymentStatus?: PaymentStatus;
    hostname: string | null;
    billingCycle: BillingCycleCode | null;
    createdAt: string;
    items: Array<{
      id: string;
      planName: string;
      productType: ProductType;
      operatingSystemName: string;
      billingCycle: BillingCycleCode;
      quantity: number;
      unitBasePaise: number;
      osModifierPaise: number;
      discountPaise: number;
      lineTotalPaise: number;
    }>;
  };
  paymentReference: {
    transactionReference: string;
    paymentMethod: string | null;
    capturedAt: string | null;
  } | null;
}

export interface CustomerMonitoringStatusDto {
  serverId: string;
  hostname: string;
  displayName: string;
  serverStatus: ServerStatus;
  isConfigured: boolean;
  isEnabled: boolean;
  monitoringState: MonitoringHealthState;
  latestObservedAt: string | null;
  telemetryAgeSeconds: number | null;
  isStale: boolean;
  isUnreachable: boolean;
  legacyMonitoringStatus: MonitoringStatus;
  reportingIntervalSeconds: number | null;
  staleThresholdSeconds?: number;
  unreachableThresholdSeconds?: number;
  openAlertsCount: number;
}

export interface CustomerMonitoringMetricSampleDto {
  id: string;
  source: string;
  observedAt: string;
  receivedAt: string;
  bootId: string | null;
  cpuUsagePercent: number;
  memoryUsedBytes: string;
  memoryTotalBytes: string | null;
  memoryUsagePercent: number | null;
  ramUsedMB: number;
  diskUsedBytes: string;
  diskTotalBytes: string | null;
  diskUsagePercent: number | null;
  networkReceivedBytes: string;
  networkTransmittedBytes: string;
  networkRxDeltaBytes: string;
  networkTxDeltaBytes: string;
  uptimeSeconds: string | null;
  extraMetrics: Record<string, unknown> | null;
}

export interface CustomerMonitoringAlertItemDto {
  id: string;
  alertType: MonitoringAlertType;
  severity: MonitoringAlertSeverity;
  status: MonitoringAlertStatus;
  title: string;
  message: string;
  metricValue: number | null;
  thresholdValue: number | null;
  unit: string | null;
  triggeredAt: string;
  lastObservedAt: string;
  acknowledgedAt?: string | null;
  resolvedAt?: string | null;
  resolutionReason?: string | null;
}

export interface CustomerMonitoringLatestDto {
  serverId: string;
  hostname: string;
  serverStatus: ServerStatus;
  isConfigured: boolean;
  monitoringState: MonitoringHealthState;
  latestObservedAt: string | null;
  telemetryAgeSeconds: number | null;
  isStale: boolean;
  isUnreachable: boolean;
  metrics: CustomerMonitoringMetricSampleDto | null;
  activeAlerts: CustomerMonitoringAlertItemDto[];
}

export interface CustomerMonitoringHistoryPointDto {
  timestamp: string;
  sampleCount: number;
  cpuAvgPercent: number | null;
  cpuMaxPercent: number | null;
  memoryAvgPercent: number | null;
  memoryMaxPercent: number | null;
  diskAvgPercent: number | null;
  diskMaxPercent: number | null;
  networkRxDeltaBytes: string;
  networkTxDeltaBytes: string;
  uptimeSeconds: string | null;
}

export interface CustomerMonitoringHistoryDto {
  serverId: string;
  hostname: string;
  monitoringState: MonitoringHealthState;
  resolution: MonitoringMetricResolution;
  startDate: string;
  endDate: string;
  pointCount: number;
  summary: {
    sampleCount: number;
    avgCpuPercent: number | null;
    maxCpuPercent: number | null;
    avgMemoryPercent: number | null;
    maxMemoryPercent: number | null;
  };
  points: CustomerMonitoringHistoryPointDto[];
}

export interface CustomerBandwidthUsageDto {
  serverId: string;
  hostname: string;
  measurementUnitStandard: string;
  monitoringState: MonitoringHealthState;
  currentPeriod: {
    periodStart: string | null;
    periodEnd: string | null;
    rxBytes: string;
    txBytes: string;
    totalBytes: string;
    allowanceBytes: string | null;
    remainingBytes: string | null;
    overageBytes: string;
    usagePercent: number | null;
    lastSampleObservedAt: string | null;
  };
  history: Array<{
    id: string;
    periodStart: string;
    periodEnd: string;
    rxBytes: string;
    txBytes: string;
    totalBytes: string;
    allowanceBytes: string | null;
    usagePercent: number | null;
  }>;
}

export interface CustomerMonitoringSummaryDto {
  totalServers: number;
  monitoredServersCount: number;
  countsByState: Record<MonitoringHealthState, number>;
  openAlerts: {
    total: number;
    critical: number;
    warning: number;
    info: number;
  };
  servers: Array<{
    serverId: string;
    hostname: string;
    displayName: string;
    serverStatus: ServerStatus;
    monitoringState: MonitoringHealthState;
    latestObservedAt: string | null;
  }>;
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
  monitoring?: {
    healthyServers: number;
    staleServers: number;
    unreachableServers: number;
    waitingForFirstReport: number;
    unresolvedAlerts: number;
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
    order: { id: string; orderNumber: string; status?: OrderStatus };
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
  monitoringSummary?: {
    isEnabled: boolean;
    monitoringState: MonitoringHealthState;
    source: string | null;
    latestObservedAt: string | null;
    reportingIntervalSeconds: number | null;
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

export interface AdminServersSummaryDto {
  totalServers: number;
  activeServers: number;
  suspendedServers: number;
  pendingServers: number;
  provisioningServers: number;
  terminatedServers: number;
  failedServers: number;
  expiredServers: number;
  countsByStatus: Record<ServerStatus, number>;
  byProductType: Record<ProductType, number>;
  byMonitoringStatus: Record<string, number>;
}

export interface AdminOrdersSummaryDto {
  totalOrders: number;
  totalOrderValuePaise: number;
  countsByStatus: Record<OrderStatus, number>;
  byProductType?: Array<{ productType: ProductType; ordersCount: number; unitsCount: number }>;
  byBillingCycle?: Array<{ billingCycle: BillingCycleCode; ordersCount: number; unitsCount: number }>;
}

export interface AdminOrderListItemDto {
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
  customer: { id: string; fullName: string; email: string; status?: string };
  provisioningStatus: {
    totalUnits: number;
    provisionedServers: number;
    activeServers: number;
    pendingUnits: number;
  };
  items: Array<{
    id: string;
    planId: string;
    productType: ProductType;
    operatingSystemId: string;
    billingCycle: BillingCycleCode;
    hostname: string | null;
    quantity: number;
    unitPricePaise: number;
    osPricePaise: number;
    discountPaise: number;
    totalPricePaise: number;
    planSnapshot: Record<string, unknown>;
    operatingSystemSnapshot: Record<string, unknown>;
  }>;
  payments: Array<{
    id: string;
    providerOrderId: string;
    providerPaymentId: string | null;
    amountPaise: number;
    verifiedAmountPaise: number | null;
    currency: string;
    status: PaymentStatus;
    paymentMethod: string | null;
    capturedAt: string | null;
    createdAt: string;
  }>;
  invoice: {
    id: string;
    invoiceNumber: string;
    status: string;
    totalPaise: number;
    issuedAt: string | null;
  } | null;
}

export interface AdminPaymentsSummaryDto {
  currency: string;
  totalCapturedPayments: number;
  totalCapturedAmountPaise: number;
  refundedPaymentsCount: number;
  refundedAmountPaise: number;
  pendingPaymentAttempts: number;
  authorizedPaymentAttempts: number;
  failedPaymentAttempts: number;
  needsReconciliationCount: number;
  countsByStatus: Record<PaymentStatus, number>;
}

export interface AdminPaymentDetailDto {
  id: string;
  provider: string;
  providerOrderId: string;
  providerPaymentId: string | null;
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
  order?: { id: string; orderNumber: string; status: OrderStatus; totalPaise?: number };
  customer?: { id: string; fullName: string; email: string };
}

export interface AdminInvoiceDetailDto {
  id: string;
  invoiceNumber: string;
  status: string;
  subtotalPaise: number;
  taxPaise: number;
  discountPaise: number;
  totalPaise: number;
  currency: string;
  issuedAt: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: { id: string; fullName: string; email: string; status?: string };
  order?: {
    id: string;
    orderNumber: string;
    status: OrderStatus;
    taxRateBps: number;
    createdAt: string;
    items: Array<{
      id: string;
      billingCycle: BillingCycleCode;
      quantity: number;
      hostname: string | null;
      unitPricePaise: number;
      osPricePaise: number;
      discountPaise: number;
      totalPricePaise: number;
      planSnapshot: Record<string, unknown>;
      operatingSystemSnapshot: Record<string, unknown>;
    }>;
    payments: Array<{
      id: string;
      provider: string;
      providerOrderId: string;
      providerPaymentId: string | null;
      amountPaise: number;
      verifiedAmountPaise: number | null;
      currency: string;
      status: PaymentStatus;
      capturedAt: string | null;
    }>;
  };
}

export type AnalyticsGranularity = "daily" | "weekly" | "monthly";

export interface AdminRevenueAnalyticsDto {
  granularity: AnalyticsGranularity;
  currency: string;
  range: { startDate: string; endDate: string };
  totals: { capturedRevenuePaise: number; capturedPaymentsCount: number };
  series: Array<{
    bucketStart: string;
    capturedRevenuePaise: number;
    capturedPaymentsCount: number;
  }>;
}

export interface AdminCustomerAnalyticsDto {
  granularity: AnalyticsGranularity;
  range: { startDate: string; endDate: string };
  totals: {
    totalCustomers: number;
    activeCustomers: number;
    verifiedCustomers: number;
  };
  periodTotals: {
    newCustomersCount: number;
    verifiedRegistrationsCount: number;
  };
  series: Array<{
    bucketStart: string;
    registrationsCount: number;
    verifiedRegistrationsCount: number;
  }>;
}

export interface AdminOrderAnalyticsDto {
  granularity: AnalyticsGranularity;
  currency: string;
  range: { startDate: string; endDate: string };
  totals: {
    ordersCount: number;
    totalOrderValuePaise: number;
    countsByStatus: Record<OrderStatus, number>;
    productTypeDistribution: Record<
      ProductType,
      { ordersCount: number; unitsCount: number; itemSubtotalPaise: number }
    >;
  };
  series: Array<{
    bucketStart: string;
    ordersCount: number;
    totalOrderValuePaise: number;
    cancelledCount: number;
    paidOrFulfilledCount: number;
  }>;
}

export interface AdminPlanAnalyticsDto {
  currency: string;
  range: { startDate: string; endDate: string };
  plans: Array<{
    planId: string;
    name: string;
    slug: string;
    productType: ProductType;
    isActive: boolean;
    totalOrdersCount: number;
    nonCancelledOrdersCount: number;
    totalUnits: number;
    nonCancelledOrderValuePaise: number;
  }>;
}

export interface AdminPaymentAnalyticsDto {
  granularity: AnalyticsGranularity;
  currency: string;
  range: { startDate: string; endDate: string };
  totals: {
    totalAttemptsCount: number;
    capturedCount: number;
    failedCount: number;
    pendingOrAuthorizedCount: number;
    refundedCount: number;
    capturedAmountPaise: number;
    successRatePercent: number;
    successRateDefinition: {
      formula: string;
      numerator: string;
      denominator: string;
      numeratorCount: number;
      denominatorCount: number;
    };
  };
  series: Array<{
    bucketStart: string;
    totalAttemptsCount: number;
    capturedCount: number;
    failedCount: number;
    pendingOrAuthorizedCount: number;
    refundedCount: number;
    capturedAmountPaise: number;
  }>;
}

export interface AdminMonitoringOverviewDto {
  fleetCounts: {
    totalNonTerminatedServers: number;
    activeServers: number;
    monitoredConfiguredServers: number;
    countsByState: Record<MonitoringHealthState, number>;
  };
  utilizationAverages: {
    sampledMonitoredServers: number;
    avgCpuPercent: number | null;
    avgMemoryPercent: number | null;
    avgDiskPercent: number | null;
  };
  alertsSummary: {
    totalUnresolved: number;
    bySeverity: Record<MonitoringAlertSeverity, number>;
    byType: Partial<Record<MonitoringAlertType, number>>;
  };
  backgroundJobs: Array<{
    jobName: string;
    holderId: string;
    expiresAt: string;
    lastSucceededAt: string | null;
    lastFailedAt: string | null;
    lastError: string | null;
  }>;
}

export interface AdminFleetMonitoringItemDto {
  serverId: string;
  hostname: string;
  displayName: string;
  serverStatus: ServerStatus;
  region: string | null;
  customer: { id: string; fullName: string; email: string };
  provider: { id: string; name: string; providerType: string } | null;
  monitoringState: MonitoringHealthState;
  legacyMonitoringStatus: MonitoringStatus;
  isEnabled: boolean;
  latestObservedAt: string | null;
  openAlertsCount: number;
  latestMetrics: CustomerMonitoringMetricSampleDto | null;
}

export interface AdminServerMonitoringConfigDto {
  serverId: string;
  isEnabled: boolean;
  source: string;
  monitoringState: MonitoringHealthState;
  legacyMonitoringStatus: MonitoringStatus;
  reportingIntervalSeconds: number;
  staleThresholdSeconds: number;
  unreachableThresholdSeconds: number;
  bandwidthLimitBytes: string | null;
  latestObservedAt: string | null;
  latestBootId: string | null;
  lastErrorMessage: string | null;
  enabledAt: string | null;
  disabledAt: string | null;
  activeCredential: {
    id: string;
    credentialIdentifier: string;
    isActive: boolean;
    lastUsedAt: string | null;
    expiresAt: string | null;
    createdAt: string;
  } | null;
}

export interface AdminServerMonitoringDetailDto {
  server: {
    id: string;
    hostname: string;
    displayName: string;
    status: ServerStatus;
    region: string | null;
    providerServerId: string | null;
    customer: { id: string; fullName: string; email: string };
    provider: { id: string; name: string; providerType: string } | null;
  };
  monitoring: {
    isConfigured: boolean;
    isEnabled: boolean;
    source: string;
    monitoringState: MonitoringHealthState;
    legacyMonitoringStatus: MonitoringStatus;
    reportingIntervalSeconds: number | null;
    staleThresholdSeconds: number | null;
    unreachableThresholdSeconds: number | null;
    latestObservedAt: string | null;
    latestBootId: string | null;
    lastErrorMessage: string | null;
    activeCredential: {
      id: string;
      credentialIdentifier: string;
      lastUsedAt: string | null;
      expiresAt: string | null;
      createdAt: string;
    } | null;
  };
  latestMetrics: CustomerMonitoringMetricSampleDto | null;
  activeAlerts: Array<
    CustomerMonitoringAlertItemDto & {
      acknowledgementNote?: string | null;
    }
  >;
}

export interface AdminMonitoringAlertListItemDto extends CustomerMonitoringAlertItemDto {
  serverId: string;
  server: {
    id: string;
    hostname: string;
    displayName: string;
    status: ServerStatus;
    user: { id: string; fullName: string; email: string };
  };
  acknowledgedBy: { id: string; fullName: string; email: string } | null;
  acknowledgementNote: string | null;
}

export interface AdminProviderMonitoringSummaryDto {
  scope: string;
  providers: Array<{
    providerId: string;
    providerName: string;
    providerType: string;
    isActive: boolean;
    upstreamAdapterStatus: string;
    managedNonTerminatedServers: number;
    activeServers: number;
    stateCounts: Record<MonitoringHealthState, number>;
    openAlertsCount: number;
  }>;
}
