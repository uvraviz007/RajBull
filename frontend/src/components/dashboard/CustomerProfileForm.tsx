"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, RefreshCw, Save, ShieldCheck } from "lucide-react";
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
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/context/AuthContext";
import { ApiClientError } from "@/lib/apiClient";
import {
  fetchCustomerProfile,
  isSessionExpiredError,
  updateCustomerProfile,
} from "@/services/customerDashboardService";
import type { CustomerProfileDto } from "@/types/vps";

export function CustomerProfileForm() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const { addToast } = useToast();

  const [profile, setProfile] = useState<CustomerProfileDto | null>(null);
  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void fetchCustomerProfile()
      .then((data) => {
        if (!active) return;
        setProfile(data);
        setFullName(data.fullName);
        setPhoneNumber(data.phoneNumber ?? "");
        setCompanyName(data.companyName ?? "");
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isSessionExpiredError(err)) {
          router.replace("/login?next=/dashboard/profile");
          return;
        }
        setError(err instanceof Error ? err.message : "Unable to load profile.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey, router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const trimmedName = fullName.trim();
    const trimmedPhone = phoneNumber.trim();
    const trimmedCompany = companyName.trim();

    if (trimmedName.length < 2 || trimmedName.length > 120) {
      setError("Full name must be between 2 and 120 characters.");
      return;
    }
    if (trimmedPhone && (trimmedPhone.length < 7 || trimmedPhone.length > 30)) {
      setError("Phone number must be between 7 and 30 characters.");
      return;
    }
    if (trimmedCompany.length > 150) {
      setError("Company name must not exceed 150 characters.");
      return;
    }
    setSaving(true);
    try {
      const updated = await updateCustomerProfile({
        fullName: trimmedName,
        phoneNumber: trimmedPhone || null,
        companyName: trimmedCompany || null,
      });
      setProfile(updated);
      await refreshUser();
      addToast({
        variant: "success",
        title: "Profile updated",
        description: "Your customer profile details have been saved.",
      });
    } catch (err) {
      if (isSessionExpiredError(err)) {
        router.replace("/login?next=/dashboard/profile");
        return;
      }
      setError(err instanceof ApiClientError ? err.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <Skeleton className="h-72 w-full" />;
  }

  if (!profile && error) {
    return (
      <ErrorMessage
        title="Profile unavailable"
        message={error}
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

  if (!profile) return null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Customer Identity</CardTitle>
          <CardDescription>
            Update your name, contact phone, and optional organization details
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {error && <ErrorMessage title="Update failed" message={error} />}

          <dl className="grid gap-4 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Email Address</dt>
              <dd className="mt-1 font-semibold text-[var(--text-primary)]">{profile.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Account Role</dt>
              <dd className="mt-1 font-semibold text-[var(--text-primary)]">{profile.role}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Account Status</dt>
              <dd className="mt-1">
                <Badge variant="primary" size="sm">
                  {profile.status}
                </Badge>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Email Verification</dt>
              <dd className="mt-1 inline-flex items-center gap-1.5 font-semibold text-[var(--color-success)]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>{profile.emailVerified ? "Verified" : "Unverified"}</span>
              </dd>
            </div>
          </dl>

          <p className="text-xs text-[var(--text-muted)]">
            Account email and role remain locked for billing and audit integrity. To change your
            password or manage active login sessions, visit{" "}
            <Link href="/dashboard/security" className="font-semibold text-[var(--color-primary)] underline">
              <ShieldCheck className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
              Security &amp; Sessions
            </Link>
            .
          </p>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <Input
              label="Full name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Phone number (Optional)"
                type="tel"
                placeholder="+91 98XXXXXXXX"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
              />
              <Input
                label="Company name (Optional)"
                type="text"
                placeholder="Company or studio name"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              isLoading={saving}
              leftIcon={<Save className="h-4 w-4" />}
            >
              Save Profile Changes
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
