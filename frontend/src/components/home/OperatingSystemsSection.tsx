"use client";

import { useEffect, useState } from "react";
import { Info, Monitor, RefreshCw, Terminal } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Container } from "@/components/ui/Container";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Skeleton } from "@/components/ui/Skeleton";
import { fetchPublicOperatingSystems, formatPaiseToInr } from "@/services/catalogService";
import type { ApiOperatingSystem } from "@/types/vps";

export interface OperatingSystemsSectionProps {
  family?: "LINUX" | "WINDOWS";
  title?: string;
  description?: string;
}

/**
 * Live catalog-backed Operating System showcase for home and product pages.
 */
export function OperatingSystemsSection({
  family,
  title = "Supported Operating System Templates",
  description = "Live operating system options available across active RAJBULL VPS plans.",
}: OperatingSystemsSectionProps) {
  const [operatingSystems, setOperatingSystems] = useState<ApiOperatingSystem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void fetchPublicOperatingSystems(family)
      .then((items) => {
        if (!active) return;
        setOperatingSystems(items);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load supported operating systems from the server.",
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [family, refreshKey]);

  return (
    <section className="border-y border-[var(--border-default)] bg-[var(--bg-surface)] py-16 sm:py-20">
      <Container>
        <SectionHeading
          eyebrow="Operating Systems"
          title={title}
          description={description}
        />

        {loading && (
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
            {Array.from({ length: family ? 3 : 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-44 w-full" />
            ))}
          </div>
        )}

        {!loading && error && (
          <div className="mt-10">
            <ErrorMessage
              title="Operating systems unavailable"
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
          </div>
        )}

        {!loading && !error && operatingSystems.length === 0 && (
          <div className="mt-10">
            <EmptyState
              title="No active operating systems found"
              description="No operating system templates are currently enabled in the catalog."
            />
          </div>
        )}

        {!loading && !error && operatingSystems.length > 0 && (
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {operatingSystems.map((os) => {
              const isWindows = os.family === "WINDOWS";
              return (
                <Card key={os.id} className="h-full">
                  <CardContent className="flex h-full flex-col justify-between p-6">
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-subtle)] text-[var(--color-primary)]"
                            aria-hidden="true"
                          >
                            {isWindows ? (
                              <Monitor className="h-5 w-5" />
                            ) : (
                              <Terminal className="h-5 w-5" />
                            )}
                          </div>
                          <div>
                            <h3 className="text-lg font-bold text-[var(--text-primary)]">
                              {os.name}
                            </h3>
                            <p className="text-xs font-mono text-[var(--text-muted)]">
                              {os.version} • {os.architecture}
                            </p>
                          </div>
                        </div>

                        <Badge variant={isWindows ? "secondary" : "primary"} size="sm">
                          {isWindows ? "RDP / Windows" : "SSH / Linux"}
                        </Badge>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-[var(--border-default)] pt-3 text-xs">
                      <span className="font-medium text-[var(--text-muted)]">
                        OS License Modifier
                      </span>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {os.priceModifierPaise > 0
                          ? `+${formatPaiseToInr(os.priceModifierPaise)}/mo`
                          : "Included"}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        <div
          role="note"
          className="mx-auto mt-8 flex max-w-3xl items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] px-4 py-3 text-xs text-[var(--color-info)] sm:text-sm"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Operating system availability, architecture, and applicable Windows Server license
            modifiers are retrieved directly from the live RAJBULL VPS catalog during plan
            configuration.
          </span>
        </div>
      </Container>
    </section>
  );
}
