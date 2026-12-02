"use client";

import { useState } from "react";
import {
  BarChart3,
  LayoutDashboard,
  Layers,
  Receipt,
  Server,
  Settings,
  Users,
  Wrench,
} from "lucide-react";
import { AdminAnalyticsTab } from "@/components/admin/AdminAnalyticsTab";
import { AdminCatalogTab } from "@/components/admin/AdminCatalogTab";
import { AdminCustomersTab } from "@/components/admin/AdminCustomersTab";
import { AdminOrdersBillingTab } from "@/components/admin/AdminOrdersBillingTab";
import { AdminOverviewTab } from "@/components/admin/AdminOverviewTab";
import { AdminProvisioningTab } from "@/components/admin/AdminProvisioningTab";
import { AdminServersTab } from "@/components/admin/AdminServersTab";
import { AdminSettingsLogsTab } from "@/components/admin/AdminSettingsLogsTab";
import { Badge } from "@/components/ui/Badge";
import type { ServerOwnerUser } from "@/lib/serverAuth";
import { cn } from "@/utils/cn";

type AdminTabId =
  | "overview"
  | "provisioning"
  | "servers"
  | "customers"
  | "billing"
  | "catalog"
  | "analytics"
  | "settings";

const ADMIN_TABS: Array<{
  id: AdminTabId;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "provisioning", label: "Provisioning Queue", icon: Wrench },
  { id: "servers", label: "Servers", icon: Server },
  { id: "customers", label: "Customers", icon: Users },
  { id: "billing", label: "Orders & Billing", icon: Receipt },
  { id: "catalog", label: "Plans & Providers", icon: Layers },
  { id: "analytics", label: "Revenue", icon: BarChart3 },
  { id: "settings", label: "Settings & Security", icon: Settings },
];

export interface AdminPortalWorkspaceProps {
  owner: ServerOwnerUser;
}

export function AdminPortalWorkspace({ owner }: AdminPortalWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<AdminTabId>("overview");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Badge variant="highlight" size="md">
            OWNER • MFA Verified Session
          </Badge>
          <h1 className="mt-2 text-3xl font-extrabold text-[var(--color-primary)]">
            RAJBULL VPS Owner Portal
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Signed in as {owner.fullName} ({owner.email}). Manage manual VPS provisioning,
            server lifecycle transitions, customers, catalog, and security controls.
          </p>
        </div>
      </div>

      {/* Tab Bar */}
      <div
        role="tablist"
        aria-label="Owner portal sections"
        className="flex flex-wrap gap-2 rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-2 shadow-[var(--shadow-xs)]"
      >
        {ADMIN_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "inline-flex items-center gap-2 rounded-[var(--radius-lg)] px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm cursor-pointer",
                isActive
                  ? "bg-[var(--color-primary)] text-white shadow-[var(--shadow-xs)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === "overview" && (
        <AdminOverviewTab onNavigateTab={(tab) => setActiveTab(tab as AdminTabId)} />
      )}
      {activeTab === "provisioning" && <AdminProvisioningTab />}
      {activeTab === "servers" && <AdminServersTab />}
      {activeTab === "customers" && <AdminCustomersTab />}
      {activeTab === "billing" && <AdminOrdersBillingTab />}
      {activeTab === "catalog" && <AdminCatalogTab />}
      {activeTab === "analytics" && <AdminAnalyticsTab />}
      {activeTab === "settings" && <AdminSettingsLogsTab />}
    </div>
  );
}
