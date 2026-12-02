"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, Save } from "lucide-react";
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
  updateCustomerProfile,
} from "@/services/customerDashboardService";
import type { CustomerProfileDto } from "@/types/vps";

export function CustomerProfileForm() {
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
        setError(err instanceof Error ? err.message : "Unable to load profile.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (fullName.trim().length < 2) {
      setError("Full name must be at least 2 characters.");
      return;
    }
    setSaving(true);
    try {
      const updated = await updateCustomerProfile({
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim() || null,
        companyName: companyName.trim() || null,
      });
      setProfile(updated);
      await refreshUser();
      addToast({
        variant: "success",
        title: "Profile updated",
        description: "Your customer profile details have been saved.",
      });
    } catch (err) {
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

          <dl className="grid gap-4 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Email Address</dt>
              <dd className="mt-1 font-semibold text-[var(--text-primary)]">{profile.email}</dd>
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
