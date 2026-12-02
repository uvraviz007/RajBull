"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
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
  createAdminProvider,
  fetchAdminOperatingSystems,
  fetchAdminPlans,
  fetchAdminProviders,
  toggleAdminProviderStatus,
  updateAdminPlanStatus,
} from "@/services/adminPortalService";
import { formatPaiseToInr, formatRam, getCyclePrice } from "@/services/catalogService";
import type {
  AdminProviderDto,
  ApiOperatingSystem,
  ApiPlan,
  PlanAvailabilityStatus,
  ProductType,
} from "@/types/vps";

export function AdminCatalogTab() {
  const { addToast } = useToast();
  const [plans, setPlans] = useState<ApiPlan[]>([]);
  const [providers, setProviders] = useState<AdminProviderDto[]>([]);
  const [oses, setOses] = useState<ApiOperatingSystem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // New Provider Modal
  const [providerModalOpen, setProviderModalOpen] = useState(false);
  const [provName, setProvName] = useState("");
  const [provType, setProvType] = useState("CLOUD_RESELLER");
  const [provRegions, setProvRegions] = useState("blr1, bom1");
  const [provLinux, setProvLinux] = useState(true);
  const [provWindows, setProvWindows] = useState(true);
  const [provWebsite, setProvWebsite] = useState("");
  const [provSaving, setProvSaving] = useState(false);
  const [provError, setProvError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchAdminPlans({ limit: 50 }),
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
        setError(err instanceof Error ? err.message : "Unable to load catalog & providers.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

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
      addToast({
        variant: "error",
        title: "Update failed",
        description: err instanceof ApiClientError ? err.message : "Unable to update plan.",
      });
    } finally {
      setBusyId(null);
    }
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
      addToast({
        variant: "error",
        title: "Update failed",
        description: err instanceof ApiClientError ? err.message : "Unable to update provider.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateProvider = async (event: FormEvent<HTMLFormElement>) => {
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
      await createAdminProvider({
        name: provName.trim(),
        providerType: provType.trim() || "CLOUD_RESELLER",
        supportedProductTypes,
        availableRegions: regions,
        websiteUrl: provWebsite.trim() || undefined,
      });
      setProviderModalOpen(false);
      setProvName("");
      setProvWebsite("");
      addToast({
        variant: "success",
        title: "Provider created",
        description: "Upstream infrastructure provider is ready for provisioning assignment.",
      });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setProvError(
        err instanceof ApiClientError ? err.message : "Failed to create provider.",
      );
    } finally {
      setProvSaving(false);
    }
  };

  if (loading) return <Skeleton className="h-72 w-full" />;
  if (error) return <ErrorMessage title="Catalog error" message={error} />;

  return (
    <div className="space-y-6">
      {/* VPS Plans */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle>VPS Plans ({plans.length})</CardTitle>
            <CardDescription>
              Manage live plan stock status and review INR monthly pricing
            </CardDescription>
          </div>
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
                        {plan.isActive ? "Enabled" : "Disabled"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {plan.cpuCores} vCPU • {formatRam(plan.ramMB)} • {plan.storageGB} GB{" "}
                      {plan.storageType} • Monthly:{" "}
                      {monthly ? formatPaiseToInr(monthly.netAmountPaise) : "N/A"}
                    </p>
                  </div>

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
              Third-party upstream reselling providers assigned during manual VPS provisioning
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => {
              setProvError(null);
              setProviderModalOpen(true);
            }}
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
                      {prov.supportedProductTypes.join(", ")} • Assigned Servers:{" "}
                      {prov.associatedServerCount}
                    </p>
                  </div>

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
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Operating Systems Reference */}
      <Card>
        <CardHeader>
          <CardTitle>Catalog Operating Systems ({oses.length})</CardTitle>
          <CardDescription>Configured Linux &amp; Windows OS templates</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {oses.map((os) => (
            <div
              key={os.id}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3"
            >
              <p className="font-semibold text-[var(--text-primary)]">
                {os.name} {os.version}
              </p>
              <p className="mt-0.5 text-[var(--text-muted)]">
                {os.family} • {os.architecture} • Modifier:{" "}
                {os.priceModifierPaise > 0
                  ? `+${formatPaiseToInr(os.priceModifierPaise)}/mo`
                  : "Included"}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Create Provider Modal */}
      <Modal
        isOpen={providerModalOpen}
        onClose={() => setProviderModalOpen(false)}
        title="Add Infrastructure Provider"
        description="Register an upstream third-party VPS supplier for manual provisioning tracking."
      >
        <form onSubmit={handleCreateProvider} noValidate className="space-y-4">
          {provError && <ErrorMessage title="Validation error" message={provError} />}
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
          <Input
            label="Available Regions (Comma-separated) *"
            value={provRegions}
            onChange={(e) => setProvRegions(e.target.value)}
            required
          />
          <Input
            label="Website URL (Optional)"
            placeholder="https://provider.example.com"
            value={provWebsite}
            onChange={(e) => setProvWebsite(e.target.value)}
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
              Save Provider
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
