"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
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
import { fetchAdminRevenueAnalytics } from "@/services/adminPortalService";
import { formatPaiseToInr } from "@/services/catalogService";

export function AdminAnalyticsTab() {
  const [analytics, setAnalytics] = useState<{
    totals: { capturedRevenuePaise: number; capturedPaymentsCount: number };
    series: Array<{ bucket: string; revenuePaise: number; paymentsCount: number }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void fetchAdminRevenueAnalytics()
      .then((data) => {
        if (!active) return;
        setAnalytics(data);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unable to load revenue analytics.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  if (loading) return <Skeleton className="h-80 w-full" />;
  if (error || !analytics) {
    return (
      <ErrorMessage
        title="Revenue analytics error"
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

  const chartData = analytics.series.map((pt) => ({
    bucket: pt.bucket,
    revenueInr: Math.round(pt.revenuePaise / 100),
    paymentsCount: pt.paymentsCount,
  }));

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
              Period Captured Revenue
            </p>
            <p className="mt-2 text-3xl font-extrabold text-[var(--color-primary)]">
              {formatPaiseToInr(analytics.totals.capturedRevenuePaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
              Captured Payments
            </p>
            <p className="mt-2 text-3xl font-extrabold text-[var(--color-primary)]">
              {analytics.totals.capturedPaymentsCount}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle>Daily Captured Revenue (INR)</CardTitle>
            <CardDescription>Aggregated from verified captured Razorpay payments</CardDescription>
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
          {chartData.length === 0 ? (
            <EmptyState
              title="No captured payments in this window"
              description="Daily revenue bars appear automatically once customer payments are captured."
            />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="bucket" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip
                    formatter={(value) => [`₹${Number(value ?? 0).toLocaleString("en-IN")}`, "Revenue"]}
                  />
                  <Bar dataKey="revenueInr" fill="#1D356D" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
