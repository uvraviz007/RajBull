"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  Copy,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { ServerMonitoringSection } from "@/components/dashboard/ServerMonitoringSection";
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
  BILLING_CYCLE_OPTIONS,
  formatBandwidth,
  formatPaiseToInr,
  formatRam,
} from "@/services/catalogService";
import {
  fetchCustomerServerDetail,
  fetchCustomerServerUpgradeOptions,
  fetchCustomerServerUpgradeQuote,
  isSessionExpiredError,
  revealCustomerServerCredential,
} from "@/services/customerDashboardService";
import type {
  BillingCycleCode,
  CustomerServerDto,
  RevealedServerCredentialDto,
  UpgradeOptionsDto,
  UpgradeQuoteDto,
} from "@/types/vps";
import { formatStatusLabel, getStatusBadgeVariant } from "@/utils/statusBadges";

export function CustomerServerDetail() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const serverId = typeof params?.id === "string" ? params.id : "";
  const { addToast } = useToast();

  const redirectToLogin = useCallback(() => {
    const returnUrl = serverId
      ? `/dashboard/servers/${encodeURIComponent(serverId)}`
      : "/dashboard/servers";
    router.replace(`/login?next=${encodeURIComponent(returnUrl)}`);
  }, [router, serverId]);

  const [server, setServer] = useState<CustomerServerDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [revealModalOpen, setRevealModalOpen] = useState(false);
  const [revealPassword, setRevealPassword] = useState("");
  const [revealing, setRevealing] = useState(false);
  const [revealError, setRevealError] = useState<string | null>(null);
  const [revealedCredential, setRevealedCredential] =
    useState<RevealedServerCredentialDto | null>(null);

  const [upgradeOptions, setUpgradeOptions] = useState<UpgradeOptionsDto | null>(null);
  const [loadingUpgrades, setLoadingUpgrades] = useState(false);
  const [selectedTargetPlanId, setSelectedTargetPlanId] = useState("");
  const [selectedUpgradeCycle, setSelectedUpgradeCycle] =
    useState<BillingCycleCode>("MONTHLY");
  const [upgradeQuote, setUpgradeQuote] = useState<UpgradeQuoteDto | null>(null);
  const [quotingUpgrade, setQuotingUpgrade] = useState(false);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);

  const loadServer = useCallback(async () => {
    if (!serverId) {
      setError("Invalid server identifier.");
      setLoading(false);
      return;
    }
    try {
      const detail = await fetchCustomerServerDetail(serverId);
      setServer(detail);
      setError(null);
      setLoadingUpgrades(true);
      fetchCustomerServerUpgradeOptions(serverId)
        .then((opts) => {
          setUpgradeOptions(opts);
          setSelectedUpgradeCycle(opts.currentServer.currentBillingCycle);
          setSelectedTargetPlanId((prev) => prev || opts.options[0]?.planId || "");
        })
        .catch(() => {
          setUpgradeOptions(null);
        })
        .finally(() => setLoadingUpgrades(false));
    } catch (err) {
      if (isSessionExpiredError(err)) {
        redirectToLogin();
        return;
      }
      setError(err instanceof Error ? err.message : "Unable to load server details.");
    } finally {
      setLoading(false);
    }
  }, [serverId, redirectToLogin]);

  useEffect(() => {
    if (!serverId) return;
    let active = true;
    void fetchCustomerServerDetail(serverId)
      .then((detail) => {
        if (!active) return;
        setServer(detail);
        setError(null);
        setLoading(false);
        setLoadingUpgrades(true);
        return fetchCustomerServerUpgradeOptions(serverId)
          .then((opts) => {
            if (!active) return;
            setUpgradeOptions(opts);
            setSelectedUpgradeCycle(opts.currentServer.currentBillingCycle);
            setSelectedTargetPlanId((prev) => prev || opts.options[0]?.planId || "");
          })
          .catch(() => {
            if (active) setUpgradeOptions(null);
          })
          .finally(() => {
            if (active) setLoadingUpgrades(false);
          });
      })
      .catch((err) => {
        if (!active) return;
        if (isSessionExpiredError(err)) {
          redirectToLogin();
          return;
        }
        setError(err instanceof Error ? err.message : "Unable to load server details.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [serverId, redirectToLogin]);

  // Ensure transient credentials & password state never linger in memory on unmount
  useEffect(() => {
    return () => {
      setRevealedCredential(null);
      setRevealPassword("");
    };
  }, []);

  // Automatically clear revealed credentials after 90 seconds if not manually hidden
  useEffect(() => {
    if (!revealedCredential) return;
    const timeoutId = window.setTimeout(() => {
      setRevealedCredential(null);
      addToast({
        variant: "info",
        title: "Credentials hidden for security",
        description: "Transient credential view cleared automatically after 90 seconds.",
      });
    }, 90_000);
    return () => window.clearTimeout(timeoutId);
  }, [revealedCredential, addToast]);

  const handleRevealSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!server || revealing) return;
    setRevealError(null);
    setRevealing(true);
    try {
      const credential = await revealCustomerServerCredential({
        serverId: server.id,
        password: revealPassword || undefined,
      });
      setRevealedCredential(credential);
      setRevealPassword("");
      setRevealModalOpen(false);
      addToast({
        variant: "success",
        title: "One-time credentials revealed",
        description: "Save them securely now. View clears automatically in 90 seconds.",
      });
      void fetchCustomerServerDetail(server.id).then(setServer).catch(() => {});
    } catch (err) {
      if (isSessionExpiredError(err)) {
        setRevealPassword("");
        redirectToLogin();
        return;
      }
      if (err instanceof ApiClientError) {
        if (err.code === "RECENT_AUTH_REQUIRED") {
          setRevealError(
            "Security verification required: enter your account password below to authorize one-time credential reveal.",
          );
        } else if (err.code === "INVALID_CREDENTIALS") {
          setRevealPassword("");
          setRevealError("Account password is incorrect. Please re-enter your password.");
        } else if (err.code === "CREDENTIAL_ALREADY_REVEALED") {
          setRevealError(
            "One-time reveal has already been consumed. Request a credential rotation from support/owner if needed.",
          );
        } else if (err.code === "CREDENTIAL_EXPIRED") {
          setRevealError(
            "Initial provisioning credentials have expired. Contact support for credential rotation.",
          );
        } else if (err.code === "SERVER_TERMINATED_CREDENTIAL_UNAVAILABLE") {
          setRevealError("Credentials are unavailable because this server is terminated.");
        } else {
          setRevealError(err.message);
        }
      } else {
        setRevealError("Unable to reveal credentials for this server.");
      }
    } finally {
      setRevealing(false);
    }
  };

  const handleCalculateUpgradeQuote = async () => {
    if (!server || !selectedTargetPlanId || quotingUpgrade) return;
    setUpgradeError(null);
    setQuotingUpgrade(true);
    try {
      const quote = await fetchCustomerServerUpgradeQuote({
        serverId: server.id,
        targetPlanId: selectedTargetPlanId,
        billingCycle: selectedUpgradeCycle,
      });
      setUpgradeQuote(quote);
    } catch (err) {
      if (isSessionExpiredError(err)) {
        redirectToLogin();
        return;
      }
      setUpgradeError(
        err instanceof Error ? err.message : "Could not calculate upgrade quote.",
      );
    } finally {
      setQuotingUpgrade(false);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      addToast({
        variant: "info",
        title: `${label} copied`,
        description: "Copied to clipboard.",
      });
    } catch {
      addToast({
        variant: "error",
        title: "Clipboard copy failed",
        description: "Copy the value manually.",
      });
    }
  };

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (error || !server) {
    return (
      <ErrorMessage
        title="Server unavailable"
        message={error ?? "Could not retrieve this server."}
        action={
          <div className="flex flex-wrap gap-3">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => void loadServer()}
            >
              Retry
            </Button>
            <Link href="/dashboard/servers">
              <Button variant="primary" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                Back to Servers
              </Button>
            </Link>
          </div>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <CardTitle className="text-2xl text-[var(--color-primary)]">
                  {server.displayName || server.hostname}
                </CardTitle>
                <Badge variant={server.productType === "LINUX" ? "primary" : "secondary"}>
                  {server.productType}
                </Badge>
                <Badge variant={getStatusBadgeVariant(server.status)}>
                  {formatStatusLabel(server.status)}
                </Badge>
              </div>
              <CardDescription className="mt-1 font-mono">
                {server.hostname} • Region: {server.region ?? "Assigned upon provisioning"} •
                Order:{" "}
                <Link href={`/orders/${server.order.id}`} className="underline">
                  {server.order.orderNumber}
                </Link>
              </CardDescription>
            </div>

            <Link href="/dashboard/servers">
              <Button variant="outline" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                All Servers
              </Button>
            </Link>
          </div>
          {(server.status === "SUSPENDED" ||
            server.status === "TERMINATED" ||
            server.subscription.status === "EXPIRED") && (
            <div className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
              <strong>
                Administrative Status (
                {server.status === "ACTIVE" && server.subscription.status === "EXPIRED"
                  ? "SUBSCRIPTION EXPIRED"
                  : formatStatusLabel(server.status)}
                ):
              </strong>{" "}
              {server.status === "TERMINATED"
                ? "This server has been terminated. Historical records remain read-only and one-time credentials are no longer available."
                : server.status === "SUSPENDED"
                  ? "This VPS is currently suspended. Contact RAJBULL VPS operations if billing or policy review is needed."
                  : "This VPS subscription term has expired. Review Subscriptions or Invoices to check renewal status."}
            </div>
          )}
        </CardHeader>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Network & Specs */}
          <Card>
            <CardHeader>
              <CardTitle>Connection &amp; Hardware Specifications</CardTitle>
              <CardDescription>
                Manually provisioned server network and resource details
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <p className="text-xs text-[var(--text-muted)]">Primary IPv4</p>
                <p className="mt-1 font-mono font-semibold text-[var(--text-primary)]">
                  {server.network.ipv4Address ?? "Not assigned yet"}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <p className="text-xs text-[var(--text-muted)]">Protocol &amp; Port</p>
                <p className="mt-1 font-mono font-semibold text-[var(--text-primary)]">
                  {server.network.connectionProtocol} / Port {server.network.connectionPort} (
                  {server.network.authenticationMethod})
                </p>
              </div>
              {server.network.ipv6Address && (
                <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 sm:col-span-2">
                  <p className="text-xs text-[var(--text-muted)]">IPv6 Address</p>
                  <p className="mt-1 font-mono text-xs font-semibold text-[var(--text-primary)]">
                    {server.network.ipv6Address}
                  </p>
                </div>
              )}
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <p className="text-xs text-[var(--text-muted)]">Plan &amp; Compute</p>
                <p className="mt-1 font-semibold text-[var(--text-primary)]">
                  {server.plan.name} • {server.specs.cpuCores} vCPU •{" "}
                  {formatRam(server.specs.ramMB)}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <p className="text-xs text-[var(--text-muted)]">Storage &amp; Bandwidth</p>
                <p className="mt-1 font-semibold text-[var(--text-primary)]">
                  {server.specs.storageGB} GB {server.specs.storageType} •{" "}
                  {formatBandwidth(server.specs.bandwidthLimitGB)} (
                  {server.specs.networkSpeedMbps} Mbps)
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 sm:col-span-2">
                <p className="text-xs text-[var(--text-muted)]">Operating System</p>
                <p className="mt-1 font-semibold text-[var(--text-primary)]">
                  {server.operatingSystem.name} {server.operatingSystem.version} (
                  {server.operatingSystem.architecture})
                </p>
              </div>
            </CardContent>
          </Card>

          {/* One-Time Credential Reveal Card */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <KeyRound className="h-5 w-5 text-[var(--color-highlight)]" aria-hidden="true" />
                    <span>Initial Access Credentials</span>
                  </CardTitle>
                  <CardDescription>
                    Protected encrypted vault with one-time reveal and rate limiting
                  </CardDescription>
                </div>
                {server.credentialStatus.canReveal && (
                  <Button
                    type="button"
                    variant="highlight"
                    size="sm"
                    onClick={() => {
                      setRevealError(null);
                      setRevealPassword("");
                      setRevealModalOpen(true);
                    }}
                  >
                    Reveal One-Time Credentials
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {revealedCredential ? (
                <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2 text-xs text-[var(--color-warning)]">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{revealedCredential.securityNotice}</span>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<EyeOff className="h-3.5 w-3.5" />}
                      onClick={() => setRevealedCredential(null)}
                    >
                      Hide
                    </Button>
                  </div>

                  <div className="grid gap-3 rounded-[var(--radius-md)] bg-white p-3.5 sm:grid-cols-2">
                    <div>
                      <p className="text-xs text-[var(--text-muted)]">Username</p>
                      <div className="mt-1 flex items-center justify-between gap-2 font-mono text-xs font-semibold">
                        <span>{revealedCredential.username ?? "N/A"}</span>
                        {revealedCredential.username && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(revealedCredential.username!, "Username")}
                            className="text-[var(--color-primary)] hover:underline cursor-pointer"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <p className="text-xs text-[var(--text-muted)]">Initial Password</p>
                      <div className="mt-1 flex items-center justify-between gap-2 font-mono text-xs font-semibold">
                        <span className="break-all">
                          {revealedCredential.initialPassword ?? "SSH Key Auth Only"}
                        </span>
                        {revealedCredential.initialPassword && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(revealedCredential.initialPassword!, "Password")
                            }
                            className="text-[var(--color-primary)] hover:underline cursor-pointer"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4 text-xs text-[var(--text-secondary)]">
                  <p>
                    <strong>Credential Vault Status:</strong>{" "}
                    {!server.credentialStatus.configured
                      ? "No initial credentials have been stored yet."
                      : server.credentialStatus.canReveal
                        ? "Encrypted credentials are ready for one-time reveal."
                        : server.credentialStatus.revealedAt
                          ? `One-time credential reveal was already consumed on ${new Date(
                              server.credentialStatus.revealedAt,
                            ).toLocaleString("en-IN")}.`
                          : "Credentials cannot be revealed in the current server state."}
                  </p>
                  {server.credentialStatus.rotatedAt && (
                    <p>
                      Last rotated by owner:{" "}
                      {new Date(server.credentialStatus.rotatedAt).toLocaleString("en-IN")}
                    </p>
                  )}
                  {server.credentialStatus.sshPublicKey && (
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">Configured SSH Public Key:</p>
                      <p className="mt-1 break-all font-mono text-[11px]">
                        {server.credentialStatus.sshPublicKey}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Subscription & Upgrade Eligibility Sidebar */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Subscription Cycle</CardTitle>
              <CardDescription>Renewal status &amp; schedule</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-muted)]">Status</span>
                <Badge variant={getStatusBadgeVariant(server.subscription.status)} size="sm">
                  {formatStatusLabel(server.subscription.status)}
                </Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Billing Cycle</span>
                <span className="font-semibold">{server.subscription.billingCycle}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Renewal Amount</span>
                <span className="font-semibold text-[var(--color-primary)]">
                  {formatPaiseToInr(server.subscription.renewalPricePaise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Start Date</span>
                <span>
                  {server.subscription.startDate
                    ? new Date(server.subscription.startDate).toLocaleDateString("en-IN")
                    : "N/A"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Current Period</span>
                <span className="text-right text-xs">
                  {server.subscription.currentPeriodStart && server.subscription.currentPeriodEnd
                    ? `${new Date(server.subscription.currentPeriodStart).toLocaleDateString(
                        "en-IN",
                      )} – ${new Date(server.subscription.currentPeriodEnd).toLocaleDateString(
                        "en-IN",
                      )}`
                    : "N/A"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Next Renewal</span>
                <span>
                  {server.subscription.nextRenewalDate
                    ? new Date(server.subscription.nextRenewalDate).toLocaleDateString("en-IN")
                    : "N/A"}
                </span>
              </div>
              <p className="border-t border-[var(--border-default)] pt-2 text-[11px] text-[var(--text-muted)]">
                Automated card auto-debit is not enabled; renewals are handled through invoiced
                billing cycles.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ArrowUpRight className="h-4 w-4 text-[var(--color-highlight)]" aria-hidden="true" />
                <span>Plan Upgrade Eligibility</span>
              </CardTitle>
              <CardDescription>Higher tiers for {server.plan.name}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {loadingUpgrades && <Skeleton className="h-24 w-full" />}
              {!loadingUpgrades && upgradeOptions && !upgradeOptions.eligible && (
                <p className="text-xs text-[var(--text-muted)]">
                  {upgradeOptions.ineligibleReason ?? "This server is not eligible for upgrades."}
                </p>
              )}
              {!loadingUpgrades && upgradeOptions?.eligible && upgradeOptions.options.length === 0 && (
                <p className="text-xs text-[var(--text-muted)]">
                  You are currently on the highest active tier for this product family.
                </p>
              )}
              {!loadingUpgrades && upgradeOptions?.eligible && upgradeOptions.options.length > 0 && (
                <div className="space-y-3">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    <span className="mb-1 block">Target Higher Plan</span>
                    <select
                      value={selectedTargetPlanId}
                      onChange={(e) => {
                        setSelectedTargetPlanId(e.target.value);
                        setUpgradeQuote(null);
                      }}
                      className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-3 text-xs text-[var(--text-primary)]"
                    >
                      {upgradeOptions.options.map((opt) => (
                        <option key={opt.planId} value={opt.planId}>
                          {opt.name} ({opt.cpuCores} vCPU / {formatRam(opt.ramMB)} /{" "}
                          {opt.storageGB} GB)
                        </option>
                      ))}
                    </select>
                  </label>

                  {(() => {
                    const targetOpt = upgradeOptions.options.find(
                      (o) => o.planId === selectedTargetPlanId,
                    );
                    if (!targetOpt) return null;
                    const cpuDelta = targetOpt.cpuCores - upgradeOptions.currentServer.cpuCores;
                    const ramDelta = targetOpt.ramMB - upgradeOptions.currentServer.ramMB;
                    const diskDelta = targetOpt.storageGB - upgradeOptions.currentServer.storageGB;
                    return (
                      <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-white p-2.5 text-[11px] text-[var(--text-secondary)]">
                        <p className="font-semibold text-[var(--text-primary)]">
                          Resource Delta vs Current Plan
                        </p>
                        <p className="mt-1">
                          {cpuDelta >= 0 ? `+${cpuDelta}` : cpuDelta} vCPU •{" "}
                          {ramDelta >= 0 ? `+${formatRam(ramDelta)}` : formatRam(ramDelta)} RAM •{" "}
                          {diskDelta >= 0 ? `+${diskDelta}` : diskDelta} GB Disk
                        </p>
                      </div>
                    );
                  })()}

                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    <span className="mb-1 block">Target Billing Cycle</span>
                    <select
                      value={selectedUpgradeCycle}
                      onChange={(e) => {
                        setSelectedUpgradeCycle(e.target.value as BillingCycleCode);
                        setUpgradeQuote(null);
                      }}
                      className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-3 text-xs text-[var(--text-primary)]"
                    >
                      {BILLING_CYCLE_OPTIONS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  {upgradeError && <ErrorMessage title="Quote failed" message={upgradeError} />}

                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    fullWidth
                    isLoading={quotingUpgrade}
                    onClick={() => void handleCalculateUpgradeQuote()}
                  >
                    Preview Target Cycle Quote
                  </Button>

                  {upgradeQuote && (
                    <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 text-xs">
                      <p className="font-semibold text-[var(--color-primary)]">
                        Non-binding Upgrade Quote: {upgradeQuote.targetPlan.name} (
                        {upgradeQuote.billingCycleLabel})
                      </p>
                      <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                        <span>Cycle Base</span>
                        <span>{formatPaiseToInr(upgradeQuote.cycleBasePaise)}</span>
                      </div>
                      {upgradeQuote.cycleOsModifierPaise > 0 ? (
                        <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                          <span>OS License Modifier</span>
                          <span>{formatPaiseToInr(upgradeQuote.cycleOsModifierPaise)}</span>
                        </div>
                      ) : null}
                      {upgradeQuote.cycleDiscountPaise > 0 ? (
                        <div className="flex justify-between text-[11px] text-[var(--color-success)]">
                          <span>Cycle Discount</span>
                          <span>-{formatPaiseToInr(upgradeQuote.cycleDiscountPaise)}</span>
                        </div>
                      ) : null}
                      <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                        <span>Estimated GST</span>
                        <span>{formatPaiseToInr(upgradeQuote.taxPaise)}</span>
                      </div>
                      <div className="flex justify-between border-t border-[var(--border-default)] pt-1.5">
                        <span className="font-semibold">Total with Tax</span>
                        <strong className="text-[var(--text-primary)]">
                          {formatPaiseToInr(upgradeQuote.cycleTotalPaise)}
                        </strong>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {upgradeQuote.prorationPolicyNote}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Live Phase 10 Monitoring, Charts, Bandwidth & Alerts */}
      <ServerMonitoringSection
        serverId={server.id}
        serverStatus={server.status}
        onSessionExpired={redirectToLogin}
      />

      {/* Password Re-verification Modal for Credential Reveal */}
      <Modal
        isOpen={revealModalOpen}
        onClose={() => {
          setRevealModalOpen(false);
          setRevealPassword("");
          setRevealError(null);
        }}
        title="Reveal Initial Server Credentials"
        description="One-time credentials can only be revealed once unless rotated by the owner. Enter your account password if recent authentication verification is required."
      >
        <form onSubmit={handleRevealSubmit} noValidate className="space-y-4">
          {revealError && <ErrorMessage title="Reveal blocked" message={revealError} />}
          <Input
            label="Account password (if prompted by security check)"
            type="password"
            autoComplete="current-password"
            placeholder="Enter password to re-verify session"
            value={revealPassword}
            onChange={(e) => setRevealPassword(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRevealModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="highlight" size="sm" isLoading={revealing}>
              Confirm &amp; Reveal
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
