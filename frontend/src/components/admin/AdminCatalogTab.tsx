"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Edit3, Plus, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { ApiClientError } from "@/lib/apiClient";
import {
  createAdminPlan,
  createAdminProvider,
  fetchAdminOperatingSystems,
  fetchAdminPlans,
  fetchAdminProviders,
  isAdminAuthError,
  toggleAdminProviderStatus,
  updateAdminPlan,
  updateAdminPlanStatus,
  updateAdminProvider,
} from "@/services/adminPortalService";
import { formatPaiseToInr, formatRam, getCyclePrice } from "@/services/catalogService";
import type {
  AdminProviderDto,
  ApiOperatingSystem,
  ApiPlan,
  BillingCycleCode,
  PlanAvailabilityStatus,
  ProductType,
  StorageType,
} from "@/types/vps";

const CYCLES: BillingCycleCode[] = ["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY"];

interface CyclePriceDraft {
  enabled: boolean;
  amountInr: string;
  discountInr: string;
}

export function AdminCatalogTab() {
  const router = useRouter();
  const { addToast } = useToast();
  const [plans, setPlans] = useState<ApiPlan[]>([]);
  const [providers, setProviders] = useState<AdminProviderDto[]>([]);
  const [oses, setOses] = useState<ApiOperatingSystem[]>([]);
  const [planCategoryFilter, setPlanCategoryFilter] = useState<"" | ProductType>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Plan Create / Edit Modal
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<ApiPlan | null>(null);
  const [planName, setPlanName] = useState("");
  const [planSlug, setPlanSlug] = useState("");
  const [planDesc, setPlanDesc] = useState("");
  const [planType, setPlanType] = useState<ProductType>("LINUX");
  const [planCpu, setPlanCpu] = useState("2");
  const [planRamMb, setPlanRamMb] = useState("4096");
  const [planStorageGb, setPlanStorageGb] = useState("60");
  const [planStorageType, setPlanStorageType] = useState<StorageType>("NVME");
  const [planBandwidthGb, setPlanBandwidthGb] = useState("2000");
  const [planNetSpeed, setPlanNetSpeed] = useState("1000");
  const [planIpv4Count, setPlanIpv4Count] = useState("1");
  const [planFeaturesText, setPlanFeaturesText] = useState("");
  const [planFeatured, setPlanFeatured] = useState(false);
  const [planActive, setPlanActive] = useState(true);
  const [planAvailability, setPlanAvailability] =
    useState<PlanAvailabilityStatus>("AVAILABLE");
  const [planDisplayOrder, setPlanDisplayOrder] = useState("0");
  const [planOsIds, setPlanOsIds] = useState<string[]>([]);
  const [cyclePrices, setCyclePrices] = useState<Record<BillingCycleCode, CyclePriceDraft>>({
    MONTHLY: { enabled: true, amountInr: "499", discountInr: "0" },
    QUARTERLY: { enabled: true, amountInr: "1497", discountInr: "0" },
    HALF_YEARLY: { enabled: true, amountInr: "2994", discountInr: "0" },
    YEARLY: { enabled: true, amountInr: "5988", discountInr: "0" },
  });
  const [planSaving, setPlanSaving] = useState(false);
  const [planFormError, setPlanFormError] = useState<string | null>(null);

  // Provider Create / Edit Modal
  const [providerModalOpen, setProviderModalOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<AdminProviderDto | null>(null);
  const [provName, setProvName] = useState("");
  const [provType, setProvType] = useState("CLOUD_RESELLER");
  const [provRegions, setProvRegions] = useState("blr1, bom1");
  const [provLinux, setProvLinux] = useState(true);
  const [provWindows, setProvWindows] = useState(true);
  const [provWebsite, setProvWebsite] = useState("");
  const [provContactEmail, setProvContactEmail] = useState("");
  const [provContactPhone, setProvContactPhone] = useState("");
  const [provAccountRef, setProvAccountRef] = useState("");
  const [provNotes, setProvNotes] = useState("");
  const [provSaving, setProvSaving] = useState(false);
  const [provError, setProvError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchAdminPlans({ limit: 50, category: planCategoryFilter || undefined }),
      fetchAdminProviders({ limit: 50 }),
      fetchAdminOperatingSystems(),
    ])
      .then(([plansRes, provRes, osRes]) => {
        if (!active) return;
        setPlans(plansRes.plans);
        setProviders(provRes.providers);
        setOses(osRes);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isAdminAuthError(err)) {
          router.replace("/admin/login");
          return;
        }
        setError(err instanceof Error ? err.message : "Unable to load catalog & providers.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [planCategoryFilter, refreshKey, router]);

  const openCreatePlanModal = () => {
    setEditingPlan(null);
    setPlanFormError(null);
    setPlanName("");
    setPlanSlug("");
    setPlanDesc("");
    setPlanType("LINUX");
    setPlanCpu("2");
    setPlanRamMb("4096");
    setPlanStorageGb("60");
    setPlanStorageType("NVME");
    setPlanBandwidthGb("2000");
    setPlanNetSpeed("1000");
    setPlanIpv4Count("1");
    setPlanFeaturesText("Root access, IPv4 included, 99.9% uptime SLA");
    setPlanFeatured(false);
    setPlanActive(true);
    setPlanAvailability("AVAILABLE");
    setPlanDisplayOrder("0");
    setPlanOsIds(oses.filter((o) => o.family === "LINUX").map((o) => o.id));
    setCyclePrices({
      MONTHLY: { enabled: true, amountInr: "499", discountInr: "0" },
      QUARTERLY: { enabled: false, amountInr: "1497", discountInr: "0" },
      HALF_YEARLY: { enabled: false, amountInr: "2994", discountInr: "0" },
      YEARLY: { enabled: false, amountInr: "5988", discountInr: "0" },
    });
    setPlanModalOpen(true);
  };

  const openEditPlanModal = (plan: ApiPlan) => {
    setEditingPlan(plan);
    setPlanFormError(null);
    setPlanName(plan.name);
    setPlanSlug(plan.slug);
    setPlanDesc(plan.description ?? "");
    setPlanType(plan.productType);
    setPlanCpu(String(plan.cpuCores));
    setPlanRamMb(String(plan.ramMB));
    setPlanStorageGb(String(plan.storageGB));
    setPlanStorageType(plan.storageType);
    setPlanBandwidthGb(String(plan.bandwidthLimitGB));
    setPlanNetSpeed(String(plan.networkSpeedMbps));
    setPlanIpv4Count(String(plan.ipv4Count));
    setPlanFeaturesText(plan.features.join(", "));
    setPlanFeatured(plan.isFeatured);
    setPlanActive(plan.isActive);
    setPlanAvailability(plan.availabilityStatus);
    setPlanDisplayOrder(String(plan.displayOrder));
    setPlanOsIds(plan.operatingSystems.map((o) => o.id));
    const draft = { ...cyclePrices };
    for (const c of CYCLES) {
      const existing = plan.prices.find((p) => p.billingCycle === c);
      draft[c] = existing
        ? {
            enabled: true,
            amountInr: (existing.amountPaise / 100).toString(),
            discountInr: (existing.discountPaise / 100).toString(),
          }
        : { enabled: false, amountInr: "0", discountInr: "0" };
    }
    setCyclePrices(draft);
    setPlanModalOpen(true);
  };

  const handleSavePlan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (planSaving) return;
    setPlanFormError(null);

    if (planName.trim().length < 2) {
      setPlanFormError("Plan name must be at least 2 characters.");
      return;
    }
    if (!editingPlan && !/^[a-z0-9-]{2,80}$/.test(planSlug.trim().toLowerCase())) {
      setPlanFormError("Slug must contain 2-80 lowercase letters, numbers, or hyphens.");
      return;
    }
    if (planOsIds.length === 0) {
      setPlanFormError("Select at least one compatible operating system.");
      return;
    }

    const pricesPayload: Array<{
      billingCycle: BillingCycleCode;
      amountPaise: number;
      discountPaise: number;
      currency: "INR";
      isActive: boolean;
    }> = [];

    for (const cycle of CYCLES) {
      const row = cyclePrices[cycle];
      if (!row.enabled) continue;
      const amtPaise = Math.round(Number(row.amountInr) * 100);
      const discPaise = Math.round(Number(row.discountInr || "0") * 100);
      if (
        !Number.isFinite(amtPaise) ||
        amtPaise <= 0 ||
        !Number.isFinite(discPaise) ||
        discPaise < 0 ||
        discPaise > amtPaise
      ) {
        setPlanFormError(
          `Invalid INR pricing for ${cycle}: amount must be > 0 and discount <= amount.`,
        );
        return;
      }
      pricesPayload.push({
        billingCycle: cycle,
        amountPaise: amtPaise,
        discountPaise: discPaise,
        currency: "INR",
        isActive: true,
      });
    }

    if (pricesPayload.length === 0) {
      setPlanFormError("Enable at least one billing cycle price.");
      return;
    }

    const cpuCores = Number(planCpu);
    const ramMB = Number(planRamMb);
    const storageGB = Number(planStorageGb);
    const bandwidthLimitGB = Number(planBandwidthGb);
    const networkSpeedMbps = Number(planNetSpeed);
    const ipv4Count = Number(planIpv4Count);
    const displayOrder = Number(planDisplayOrder || "0");

    if (
      !Number.isInteger(cpuCores) ||
      cpuCores < 1 ||
      !Number.isInteger(ramMB) ||
      ramMB < 256 ||
      !Number.isInteger(storageGB) ||
      storageGB < 5 ||
      !Number.isInteger(bandwidthLimitGB) ||
      bandwidthLimitGB < 1 ||
      !Number.isInteger(networkSpeedMbps) ||
      networkSpeedMbps < 1
    ) {
      setPlanFormError("Enter valid positive integer hardware & network specifications.");
      return;
    }

    const features = planFeaturesText
      .split(",")
      .map((f) => f.trim())
      .filter(Boolean);

    setPlanSaving(true);
    try {
      if (editingPlan) {
        await updateAdminPlan(editingPlan.id, {
          name: planName.trim(),
          description: planDesc.trim() || null,
          productType: planType,
          cpuCores,
          ramMB,
          storageGB,
          storageType: planStorageType,
          bandwidthLimitGB,
          networkSpeedMbps,
          ipv4Count: Math.max(1, ipv4Count),
          features,
          isActive: planActive,
          isFeatured: planFeatured,
          availabilityStatus: planAvailability,
          displayOrder,
          prices: pricesPayload,
          operatingSystemIds: planOsIds,
        });
        addToast({
          variant: "success",
          title: "Plan updated",
          description: `${planName.trim()} updated (existing orders/subscriptions keep snapshots).`,
        });
      } else {
        await createAdminPlan({
          name: planName.trim(),
          slug: planSlug.trim().toLowerCase(),
          description: planDesc.trim() || undefined,
          productType: planType,
          cpuCores,
          ramMB,
          storageGB,
          storageType: planStorageType,
          bandwidthLimitGB,
          networkSpeedMbps,
          ipv4Count: Math.max(1, ipv4Count),
          features,
          isActive: planActive,
          isFeatured: planFeatured,
          availabilityStatus: planAvailability,
          displayOrder,
          prices: pricesPayload,
          operatingSystemIds: planOsIds,
        });
        addToast({
          variant: "success",
          title: "Plan created",
          description: `${planName.trim()} is now stored in the catalog.`,
        });
      }
      setPlanModalOpen(false);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      if (isAdminAuthError(err)) {
        router.replace("/admin/login");
        return;
      }
      setPlanFormError(
        err instanceof ApiClientError ? err.message : "Could not save VPS plan.",
      );
    } finally {
      setPlanSaving(false);
    }
  };

  const handlePlanAvailabilityChange = async (
    plan: ApiPlan,
    availabilityStatus: PlanAvailabilityStatus,
  ) => {
    setBusyId(plan.id);
    try {
      await updateAdminPlanStatus({ planId: plan.id, availabilityStatus });
      addToast({
        variant: "success",
        title: "Plan updated",
        description: `${plan.name} availability set to ${availabilityStatus}.`,
      });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      if (isAdminAuthError(err)) router.replace("/admin/login");
      addToast({
        variant: "error",
        title: "Update failed",
        description: err instanceof ApiClientError ? err.message : "Unable to update plan.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePlanActive = async (plan: ApiPlan) => {
    setBusyId(plan.id);
    try {
      await updateAdminPlanStatus({ planId: plan.id, isActive: !plan.isActive });
      addToast({
        variant: "info",
        title: "Plan status updated",
        description: `${plan.name} is now ${!plan.isActive ? "Active" : "Inactive"}.`,
      });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      if (isAdminAuthError(err)) router.replace("/admin/login");
      addToast({
        variant: "error",
        title: "Update failed",
        description: err instanceof ApiClientError ? err.message : "Unable to update plan status.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const openCreateProviderModal = () => {
    setEditingProvider(null);
    setProvError(null);
    setProvName("");
    setProvType("CLOUD_RESELLER");
    setProvRegions("blr1, bom1");
    setProvLinux(true);
    setProvWindows(true);
    setProvWebsite("");
    setProvContactEmail("");
    setProvContactPhone("");
    setProvAccountRef("");
    setProvNotes("");
    setProviderModalOpen(true);
  };

  const openEditProviderModal = (prov: AdminProviderDto) => {
    setEditingProvider(prov);
    setProvError(null);
    setProvName(prov.name);
    setProvType(prov.providerType);
    setProvRegions(prov.availableRegions.join(", "));
    setProvLinux(prov.supportedProductTypes.includes("LINUX"));
    setProvWindows(prov.supportedProductTypes.includes("WINDOWS"));
    setProvWebsite(prov.websiteUrl ?? "");
    setProvContactEmail(prov.contactEmail ?? "");
    setProvContactPhone(prov.contactPhone ?? "");
    setProvAccountRef(prov.accountReference ?? "");
    setProvNotes(prov.internalNotes ?? "");
    setProviderModalOpen(true);
  };

  const handleToggleProvider = async (prov: AdminProviderDto) => {
    setBusyId(prov.id);
    try {
      await toggleAdminProviderStatus({
        providerId: prov.id,
        isActive: !prov.isActive,
      });
      addToast({
        variant: "info",
        title: "Provider updated",
        description: `${prov.name} is now ${!prov.isActive ? "Active" : "Inactive"}.`,
      });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      if (isAdminAuthError(err)) router.replace("/admin/login");
      addToast({
        variant: "error",
        title: "Update failed",
        description: err instanceof ApiClientError ? err.message : "Unable to update provider.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveProvider = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProvError(null);
    const regions = provRegions
      .split(",")
      .map((r) => r.trim())
      .filter(Boolean);
    const supportedProductTypes: ProductType[] = [
      ...(provLinux ? (["LINUX"] as const) : []),
      ...(provWindows ? (["WINDOWS"] as const) : []),
    ];
    if (provName.trim().length < 2 || regions.length === 0 || supportedProductTypes.length === 0) {
      setProvError(
        "Enter provider name, at least one region, and select Linux and/or Windows support.",
      );
      return;
    }

    setProvSaving(true);
    try {
      if (editingProvider) {
        await updateAdminProvider(editingProvider.id, {
          name: provName.trim(),
          providerType: provType.trim() || "CLOUD_RESELLER",
          supportedProductTypes,
          availableRegions: regions,
          websiteUrl: provWebsite.trim() || null,
          contactEmail: provContactEmail.trim() || null,
          contactPhone: provContactPhone.trim() || null,
          accountReference: provAccountRef.trim() || null,
          internalNotes: provNotes.trim() || null,
        });
        addToast({
          variant: "success",
          title: "Provider updated",
          description: `${provName.trim()} metadata updated.`,
        });
      } else {
        await createAdminProvider({
          name: provName.trim(),
          providerType: provType.trim() || "CLOUD_RESELLER",
          supportedProductTypes,
          availableRegions: regions,
          websiteUrl: provWebsite.trim() || undefined,
          contactEmail: provContactEmail.trim() || undefined,
          contactPhone: provContactPhone.trim() || undefined,
          accountReference: provAccountRef.trim() || undefined,
          internalNotes: provNotes.trim() || undefined,
        });
        addToast({
          variant: "success",
          title: "Provider created",
          description: "Upstream provider metadata registered (no API secrets stored).",
        });
      }
      setProviderModalOpen(false);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      if (isAdminAuthError(err)) {
        router.replace("/admin/login");
        return;
      }
      setProvError(
        err instanceof ApiClientError ? err.message : "Failed to save provider.",
      );
    } finally {
      setProvSaving(false);
    }
  };

  if (loading) return <Skeleton className="h-72 w-full" />;
  if (error) return <ErrorMessage title="Catalog error" message={error} />;

  const matchingOsList = oses.filter((o) => o.family === planType);

  return (
    <div className="space-y-6">
      {/* VPS Plans */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>VPS Plans ({plans.length})</CardTitle>
            <CardDescription>
              Create/update Linux &amp; Windows plans, INR cycle pricing, availability, and OS support
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter plans by product type"
              value={planCategoryFilter}
              onChange={(e) => {
                setLoading(true);
                setPlanCategoryFilter(e.target.value as "" | ProductType);
              }}
              className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2.5 text-xs"
            >
              <option value="">Linux &amp; Windows</option>
              <option value="LINUX">LINUX</option>
              <option value="WINDOWS">WINDOWS</option>
            </select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => {
                setLoading(true);
                setRefreshKey((k) => k + 1);
              }}
            >
              Refresh
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={openCreatePlanModal}
            >
              Add Plan
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {plans.map((plan) => {
              const monthly = getCyclePrice(plan, "MONTHLY");
              return (
                <div
                  key={plan.id}
                  className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[var(--text-primary)]">{plan.name}</span>
                      <Badge
                        variant={plan.productType === "LINUX" ? "primary" : "secondary"}
                        size="sm"
                      >
                        {plan.productType}
                      </Badge>
                      <Badge variant={plan.isActive ? "success" : "neutral"} size="sm">
                        {plan.isActive ? "Active" : "Inactive"}
                      </Badge>
                      {plan.isFeatured && (
                        <Badge variant="highlight" size="sm">
                          Featured
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      Slug: <span className="font-mono">{plan.slug}</span> • {plan.cpuCores} vCPU •{" "}
                      {formatRam(plan.ramMB)} • {plan.storageGB} GB {plan.storageType} • Monthly:{" "}
                      {monthly ? formatPaiseToInr(monthly.netAmountPaise) : "N/A"} • OS:{" "}
                      {plan.operatingSystems.length}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Availability for ${plan.name}`}
                      disabled={busyId === plan.id}
                      value={plan.availabilityStatus}
                      onChange={(e) =>
                        void handlePlanAvailabilityChange(
                          plan,
                          e.target.value as PlanAvailabilityStatus,
                        )
                      }
                      className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2.5 text-xs font-medium"
                    >
                      <option value="AVAILABLE">AVAILABLE</option>
                      <option value="LIMITED">LIMITED</option>
                      <option value="OUT_OF_STOCK">OUT_OF_STOCK</option>
                      <option value="COMING_SOON">COMING_SOON</option>
                    </select>

                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                      onClick={() => openEditPlanModal(plan)}
                    >
                      Edit
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyId === plan.id}
                      onClick={() => void handleTogglePlanActive(plan)}
                    >
                      {plan.isActive ? "Deactivate" : "Activate"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Third-Party Infrastructure Providers */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle>Infrastructure Providers ({providers.length})</CardTitle>
            <CardDescription>
              Upstream supplier metadata only. Passwords, API keys, and SSH keys are never requested
              or stored here.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={openCreateProviderModal}
          >
            Add Provider
          </Button>
        </CardHeader>
        <CardContent>
          {providers.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No providers added yet.</p>
          ) : (
            <div className="space-y-3">
              {providers.map((prov) => (
                <div
                  key={prov.id}
                  className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[var(--text-primary)]">{prov.name}</span>
                      <Badge variant={prov.isActive ? "success" : "neutral"} size="sm">
                        {prov.isActive ? "Active" : "Inactive"}
                      </Badge>
                      <Badge variant="neutral" size="sm">
                        {prov.providerType}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      Regions: {prov.availableRegions.join(", ")} • Supported:{" "}
                      {prov.supportedProductTypes.join(", ")} • Assigned VPS:{" "}
                      {prov.associatedServerCount}
                      {prov.accountReference ? ` • Account Ref: ${prov.accountReference}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                      onClick={() => openEditProviderModal(prov)}
                    >
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyId === prov.id}
                      onClick={() => void handleToggleProvider(prov)}
                    >
                      {prov.isActive ? "Disable" : "Enable"}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Operating Systems Reference */}
      <Card>
        <CardHeader>
          <CardTitle>Catalog Operating Systems ({oses.length})</CardTitle>
          <CardDescription>
            Read-only OS templates retrieved from backend catalog. Windows licensing availability
            depends on upstream OS modifier / licensing configuration rather than assumed included
            retail keys.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {oses.map((os) => (
            <div
              key={os.id}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-1">
                <p className="font-semibold text-[var(--text-primary)]">
                  {os.name} {os.version}
                </p>
                {os.requiresLicense && (
                  <Badge variant="warning" size="sm">
                    License Required
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 text-[var(--text-muted)]">
                {os.family} • {os.architecture} • Modifier:{" "}
                {os.priceModifierPaise > 0
                  ? `+${formatPaiseToInr(os.priceModifierPaise)}/mo`
                  : "₹0/mo base modifier"}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Create / Edit Plan Modal */}
      <Modal
        isOpen={planModalOpen}
        onClose={() => setPlanModalOpen(false)}
        title={editingPlan ? `Edit VPS Plan — ${editingPlan.name}` : "Create VPS Plan"}
        description="Updates preserve pricing snapshots on existing orders and subscriptions."
        className="max-w-3xl max-h-[90vh] overflow-y-auto"
      >
        <form onSubmit={handleSavePlan} noValidate className="space-y-4 text-xs">
          {planFormError && <ErrorMessage title="Validation error" message={planFormError} />}
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Plan Name *"
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              required
            />
            {editingPlan ? (
              <Input label="Slug (Immutable)" value={planSlug} disabled />
            ) : (
              <Input
                label="Slug *"
                placeholder="e.g. linux-pro-8gb"
                value={planSlug}
                onChange={(e) => setPlanSlug(e.target.value)}
                required
              />
            )}
          </div>

          <Input
            label="Description"
            value={planDesc}
            onChange={(e) => setPlanDesc(e.target.value)}
          />

          <div className="grid gap-3 sm:grid-cols-4">
            <label className="block font-medium text-[var(--text-primary)]">
              <span className="mb-1 block">Product Type</span>
              <select
                value={planType}
                onChange={(e) => {
                  const nextType = e.target.value as ProductType;
                  setPlanType(nextType);
                  setPlanOsIds(oses.filter((o) => o.family === nextType).map((o) => o.id));
                }}
                className="h-10 w-full rounded border border-[var(--border-strong)] bg-white px-2 text-xs"
              >
                <option value="LINUX">LINUX</option>
                <option value="WINDOWS">WINDOWS</option>
              </select>
            </label>
            <Input
              label="CPU Cores *"
              type="number"
              value={planCpu}
              onChange={(e) => setPlanCpu(e.target.value)}
            />
            <Input
              label="RAM (MB) *"
              type="number"
              value={planRamMb}
              onChange={(e) => setPlanRamMb(e.target.value)}
            />
            <Input
              label="Storage (GB) *"
              type="number"
              value={planStorageGb}
              onChange={(e) => setPlanStorageGb(e.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <label className="block font-medium text-[var(--text-primary)]">
              <span className="mb-1 block">Storage Type</span>
              <select
                value={planStorageType}
                onChange={(e) => setPlanStorageType(e.target.value as StorageType)}
                className="h-10 w-full rounded border border-[var(--border-strong)] bg-white px-2 text-xs"
              >
                <option value="NVME">NVME</option>
                <option value="SSD">SSD</option>
                <option value="HDD">HDD</option>
              </select>
            </label>
            <Input
              label="Bandwidth (GB)"
              type="number"
              value={planBandwidthGb}
              onChange={(e) => setPlanBandwidthGb(e.target.value)}
            />
            <Input
              label="Network Speed (Mbps)"
              type="number"
              value={planNetSpeed}
              onChange={(e) => setPlanNetSpeed(e.target.value)}
            />
            <Input
              label="IPv4 Count"
              type="number"
              value={planIpv4Count}
              onChange={(e) => setPlanIpv4Count(e.target.value)}
            />
          </div>

          <Input
            label="Features (Comma-separated)"
            value={planFeaturesText}
            onChange={(e) => setPlanFeaturesText(e.target.value)}
          />

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block font-medium text-[var(--text-primary)]">
              <span className="mb-1 block">Availability Status</span>
              <select
                value={planAvailability}
                onChange={(e) => setPlanAvailability(e.target.value as PlanAvailabilityStatus)}
                className="h-10 w-full rounded border border-[var(--border-strong)] bg-white px-2 text-xs"
              >
                <option value="AVAILABLE">AVAILABLE</option>
                <option value="LIMITED">LIMITED</option>
                <option value="OUT_OF_STOCK">OUT_OF_STOCK</option>
                <option value="COMING_SOON">COMING_SOON</option>
              </select>
            </label>
            <Input
              label="Display Order"
              type="number"
              value={planDisplayOrder}
              onChange={(e) => setPlanDisplayOrder(e.target.value)}
            />
            <div className="flex flex-col justify-end gap-1.5 pb-1">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={planActive}
                  onChange={(e) => setPlanActive(e.target.checked)}
                />
                <span>Plan Active</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={planFeatured}
                  onChange={(e) => setPlanFeatured(e.target.checked)}
                />
                <span>Featured Plan</span>
              </label>
            </div>
          </div>

          {/* Billing Cycle INR Inputs */}
          <div className="space-y-2 rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
            <p className="font-semibold text-[var(--text-primary)]">
              Billing Cycle Pricing (INR — Converted to Integer Paise)
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {CYCLES.map((cycle) => (
                <div key={cycle} className="space-y-2 rounded border border-slate-200 bg-white p-2.5">
                  <label className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={cyclePrices[cycle].enabled}
                      onChange={(e) =>
                        setCyclePrices((prev) => ({
                          ...prev,
                          [cycle]: { ...prev[cycle], enabled: e.target.checked },
                        }))
                      }
                    />
                    <span>{cycle}</span>
                  </label>
                  {cyclePrices[cycle].enabled && (
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        label="Amount (₹)"
                        type="number"
                        step="0.01"
                        value={cyclePrices[cycle].amountInr}
                        onChange={(e) =>
                          setCyclePrices((prev) => ({
                            ...prev,
                            [cycle]: { ...prev[cycle], amountInr: e.target.value },
                          }))
                        }
                      />
                      <Input
                        label="Discount (₹)"
                        type="number"
                        step="0.01"
                        value={cyclePrices[cycle].discountInr}
                        onChange={(e) =>
                          setCyclePrices((prev) => ({
                            ...prev,
                            [cycle]: { ...prev[cycle], discountInr: e.target.value },
                          }))
                        }
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Compatible Operating Systems */}
          <div className="space-y-2">
            <p className="font-semibold text-[var(--text-primary)]">
              Compatible {planType} Operating Systems
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {matchingOsList.map((os) => (
                <label
                  key={os.id}
                  className="flex items-center gap-2 rounded border border-slate-200 p-2"
                >
                  <input
                    type="checkbox"
                    checked={planOsIds.includes(os.id)}
                    onChange={(e) =>
                      setPlanOsIds((prev) =>
                        e.target.checked
                          ? [...prev, os.id]
                          : prev.filter((id) => id !== os.id),
                      )
                    }
                  />
                  <span>
                    {os.name} {os.version} ({os.architecture})
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPlanModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={planSaving}>
              {editingPlan ? "Save Plan Changes" : "Create Plan"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Provider Modal */}
      <Modal
        isOpen={providerModalOpen}
        onClose={() => setProviderModalOpen(false)}
        title={
          editingProvider
            ? `Edit Provider — ${editingProvider.name}`
            : "Add Infrastructure Provider"
        }
        description="Upstream provider metadata only. Never enter API secrets, passwords, or private keys."
        className="max-w-xl"
      >
        <form onSubmit={handleSaveProvider} noValidate className="space-y-4">
          {provError && <ErrorMessage title="Validation error" message={provError} />}
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Provider Name *"
              placeholder="e.g. DigitalOcean / Contabo / Vultr"
              value={provName}
              onChange={(e) => setProvName(e.target.value)}
              required
            />
            <Input
              label="Provider Type *"
              value={provType}
              onChange={(e) => setProvType(e.target.value)}
              required
            />
          </div>
          <Input
            label="Available Regions (Comma-separated) *"
            value={provRegions}
            onChange={(e) => setProvRegions(e.target.value)}
            required
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Website URL (Optional)"
              placeholder="https://provider.example.com"
              value={provWebsite}
              onChange={(e) => setProvWebsite(e.target.value)}
            />
            <Input
              label="Account Reference (Non-secret)"
              placeholder="e.g. reseller-acct-01"
              value={provAccountRef}
              onChange={(e) => setProvAccountRef(e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Contact Email (Optional)"
              type="email"
              value={provContactEmail}
              onChange={(e) => setProvContactEmail(e.target.value)}
            />
            <Input
              label="Contact Phone (Optional)"
              value={provContactPhone}
              onChange={(e) => setProvContactPhone(e.target.value)}
            />
          </div>
          <Input
            label="Internal Notes (Optional)"
            value={provNotes}
            onChange={(e) => setProvNotes(e.target.value)}
          />
          <div className="flex gap-4 text-xs">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={provLinux}
                onChange={(e) => setProvLinux(e.target.checked)}
              />
              <span>Supports LINUX</span>
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={provWindows}
                onChange={(e) => setProvWindows(e.target.checked)}
              />
              <span>Supports WINDOWS</span>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setProviderModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={provSaving}>
              {editingProvider ? "Save Provider Changes" : "Save Provider"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
