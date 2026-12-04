"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  fetchAdminCustomerAnalytics,
  fetchAdminOrderAnalytics,
  fetchAdminPaymentAnalytics,
  fetchAdminPlanAnalytics,
  fetchAdminRevenueAnalytics,
  isAdminAuthError,
} from "@/services/adminPortalService";
import { formatPaiseToInr } from "@/services/catalogService";
import type {
  AdminCustomerAnalyticsDto,
  AdminOrderAnalyticsDto,
  AdminPaymentAnalyticsDto,
  AdminPlanAnalyticsDto,
  AdminRevenueAnalyticsDto,
  AnalyticsGranularity,
} from "@/types/vps";

function getIsoRangeForDays(days: number): { startDate: string; endDate: string } {
  const end = new Date();
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
  return { startDate: start.toISOString(), endDate: end.toISOString() };
}

function formatBucket(iso: string, granularity: AnalyticsGranularity): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  if (granularity === "monthly") {
    return dt.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
  }
  return dt.toLocaleDateString("en-IN", { month: "short", day: "numeric" });
}

export function AdminAnalyticsTab() {
  const router = useRouter();
  const [granularity, setGranularity] = useState<AnalyticsGranularity>("daily");
  const [windowDays, setWindowDays] = useState<number>(30);

  const [revenue, setRevenue] = useState<AdminRevenueAnalyticsDto | null>(null);
  const [customers, setCustomers] = useState<AdminCustomerAnalyticsDto | null>(null);
  const [orders, setOrders] = useState<AdminOrderAnalyticsDto | null>(null);
  const [plans, setPlans] = useState<AdminPlanAnalyticsDto | null>(null);
  const [payments, setPayments] = useState<AdminPaymentAnalyticsDto | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    const { startDate, endDate } = getIsoRangeForDays(windowDays);

    void Promise.all([
      fetchAdminRevenueAnalytics({ granularity, startDate, endDate }),
      fetchAdminCustomerAnalytics({ granularity, startDate, endDate }),
      fetchAdminOrderAnalytics({ granularity, startDate, endDate }),
      fetchAdminPlanAnalytics({ startDate, endDate, limit: 15 }),
      fetchAdminPaymentAnalytics({ granularity, startDate, endDate }),
    ])
      .then(([revRes, custRes, ordRes, planRes, payRes]) => {
        if (!active) return;
        setRevenue(revRes);
        setCustomers(custRes);
        setOrders(ordRes);
        setPlans(planRes);
        setPayments(payRes);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isAdminAuthError(err)) {
          router.replace("/admin/login");
          return;
        }
        setError(
          err instanceof Error ? err.message : "Unable to load business analytics.",
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [granularity, windowDays, refreshKey, router]);

  if (loading) return <Skeleton className="h-96 w-full" />;
  if (error || !revenue) {
    return (
      <ErrorMessage
        title="Business analytics unavailable"
        message={error ?? "Analytics data unavailable."}
        action={
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => {
              setLoading(true);
              setRefreshKey((k) => k + 1);
            }}
          >
            Retry
          </Button>
        }
      />
    );
  }

  const revenueChartData = revenue.series.map((pt) => ({
    bucket: formatBucket(pt.bucketStart, granularity),
    revenueInr: Math.round(pt.capturedRevenuePaise / 100),
    paymentsCount: pt.capturedPaymentsCount,
  }));

  const customerChartData =
    customers?.series.map((pt) => ({
      bucket: formatBucket(pt.bucketStart, granularity),
      registrations: pt.registrationsCount,
      verified: pt.verifiedRegistrationsCount,
    })) ?? [];

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div className="text-xs text-[var(--text-muted)]">
          Window:{" "}
          <strong className="text-[var(--text-primary)]">
            {new Date(revenue.range.startDate).toLocaleDateString("en-IN")} –{" "}
            {new Date(revenue.range.endDate).toLocaleDateString("en-IN")}
          </strong>{" "}
          (Granularity: {granularity})
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Analytics time range"
            value={windowDays}
            onChange={(e) => {
              setLoading(true);
              setWindowDays(Number(e.target.value));
            }}
            className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2.5 text-xs"
          >
            <option value={7}>Last 7 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
            <option value={365}>Last 365 Days</option>
          </select>

          <select
            aria-label="Analytics granularity"
            value={granularity}
            onChange={(e) => {
              setLoading(true);
              setGranularity(e.target.value as AnalyticsGranularity);
            }}
            className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2.5 text-xs"
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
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
        </div>
      </div>

      {/* KPI Definitions */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
              Captured Revenue (Gross)
            </p>
            <p className="mt-2 text-2xl font-extrabold text-[var(--color-primary)]">
              {formatPaiseToInr(revenue.totals.capturedRevenuePaise)}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Strictly CAPTURED Razorpay payments ({revenue.totals.capturedPaymentsCount})
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
              Period Order Value
            </p>
            <p className="mt-2 text-2xl font-extrabold text-[var(--color-primary)]">
              {formatPaiseToInr(orders?.totals.totalOrderValuePaise ?? 0)}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {orders?.totals.ordersCount ?? 0} created order(s) (incl. unpaid/pending)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
              Customers &amp; New Signups
            </p>
            <p className="mt-2 text-2xl font-extrabold text-[var(--color-primary)]">
              {customers?.totals.totalCustomers ?? 0} total
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              +{customers?.periodTotals.newCustomersCount ?? 0} registered in range (
              {customers?.periodTotals.verifiedRegistrationsCount ?? 0} verified)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
              Payment Success Rate
            </p>
            <p className="mt-2 text-2xl font-extrabold text-[var(--color-success)]">
              {payments
                ? `${payments.totals.successRatePercent.toFixed(1)}%`
                : "0.0%"}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {payments?.totals.capturedCount ?? 0} captured /{" "}
              {payments?.totals.failedCount ?? 0} failed finalized
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Captured Revenue Trend (INR)</CardTitle>
            <CardDescription>
              Bucketed strictly by captured payment timestamps
            </CardDescription>
          </CardHeader>
          <CardContent>
            {revenueChartData.length === 0 ? (
              <EmptyState
                title="No captured payments in range"
                description="Captured Razorpay payment bars appear once transactions capture."
              />
            ) : (
              <div className="h-72 w-full min-w-0">
                <ResponsiveContainer width="100%" height={288}>
                  <BarChart data={revenueChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="bucket" fontSize={11} />
                    <YAxis fontSize={11} />
                    <Tooltip
                      formatter={(value) => [
                        `₹${Number(value ?? 0).toLocaleString("en-IN")}`,
                        "Captured Revenue",
                      ]}
                    />
                    <Bar dataKey="revenueInr" fill="#1D356D" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Customer Registrations</CardTitle>
            <CardDescription>New signups vs email-verified accounts</CardDescription>
          </CardHeader>
          <CardContent>
            {customerChartData.length === 0 ? (
              <EmptyState
                title="No customer registrations in range"
                description="Customer registration trends populate when users sign up."
              />
            ) : (
              <div className="h-72 w-full min-w-0">
                <ResponsiveContainer width="100%" height={288}>
                  <LineChart data={customerChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="bucket" fontSize={11} />
                    <YAxis allowDecimals={false} fontSize={11} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line
                      type="monotone"
                      dataKey="registrations"
                      name="New Registrations"
                      stroke="#52366F"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="verified"
                      name="Verified Emails"
                      stroke="#C23E73"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Linux vs Windows Distribution & Popular Plans */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Linux vs Windows Distribution</CardTitle>
            <CardDescription>Orders and units split by product family</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 text-xs">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4">
              <Badge variant="primary" size="sm">
                LINUX
              </Badge>
              <p className="mt-2 text-xl font-bold text-slate-900">
                {orders?.totals.productTypeDistribution.LINUX.ordersCount ?? 0} orders
              </p>
              <p className="text-slate-600">
                {orders?.totals.productTypeDistribution.LINUX.unitsCount ?? 0} units •{" "}
                {formatPaiseToInr(
                  orders?.totals.productTypeDistribution.LINUX.itemSubtotalPaise ?? 0,
                )}
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4">
              <Badge variant="secondary" size="sm">
                WINDOWS
              </Badge>
              <p className="mt-2 text-xl font-bold text-slate-900">
                {orders?.totals.productTypeDistribution.WINDOWS.ordersCount ?? 0} orders
              </p>
              <p className="text-slate-600">
                {orders?.totals.productTypeDistribution.WINDOWS.unitsCount ?? 0} units •{" "}
                {formatPaiseToInr(
                  orders?.totals.productTypeDistribution.WINDOWS.itemSubtotalPaise ?? 0,
                )}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Popular VPS Plans</CardTitle>
            <CardDescription>Ranked by non-cancelled order demand in range</CardDescription>
          </CardHeader>
          <CardContent>
            {!plans || plans.plans.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No plan order activity recorded.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-default)] text-[var(--text-muted)] uppercase">
                      <th className="py-2 pr-3">Plan</th>
                      <th className="py-2 pr-3">Orders (Active)</th>
                      <th className="py-2 pr-3">Units</th>
                      <th className="py-2 text-right">Order Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-default)]">
                    {plans.plans.map((pl) => (
                      <tr key={pl.planId}>
                        <td className="py-2 pr-3 font-semibold text-slate-900">
                          {pl.name}{" "}
                          <span className="font-normal text-slate-500">({pl.productType})</span>
                        </td>
                        <td className="py-2 pr-3">{pl.nonCancelledOrdersCount}</td>
                        <td className="py-2 pr-3">{pl.totalUnits}</td>
                        <td className="py-2 text-right font-semibold">
                          {formatPaiseToInr(pl.nonCancelledOrderValuePaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
