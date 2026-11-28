import { AlertTriangle, Terminal, Monitor } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { operatingSystems } from "@/data/operating-systems";
import type { OperatingSystemOption } from "@/types/vps";

export interface OperatingSystemsSectionProps {
  items?: OperatingSystemOption[];
  title?: string;
  description?: string;
}

/**
 * Homepage Section 5 (and reusable on product pages):
 * Clean operating system grid distinguishing proposed templates from unconfirmed licensing.
 */
export function OperatingSystemsSection({
  items = operatingSystems,
  title = "Planned Operating System Options",
  description = "Review proposed Linux distributions and Windows Server options. Final OS images and Windows Server licensing will be confirmed prior to production launch.",
}: OperatingSystemsSectionProps) {
  return (
    <section className="border-y border-[var(--border-default)] bg-[var(--bg-surface)] py-16 sm:py-20">
      <Container>
        <SectionHeading
          eyebrow="Operating Systems"
          title={title}
          description={description}
        />

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((os) => {
            const requiresConfirmation = os.status === "Confirmation Required";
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
                          {os.family === "linux" ? (
                            <Terminal className="h-5 w-5" />
                          ) : (
                            <Monitor className="h-5 w-5" />
                          )}
                        </div>
                        <h3 className="text-lg font-bold text-[var(--text-primary)]">
                          {os.name}
                        </h3>
                      </div>

                      <Badge
                        variant={requiresConfirmation ? "warning" : "neutral"}
                        size="sm"
                      >
                        {os.status}
                      </Badge>
                    </div>

                    <p className="mt-3 text-sm leading-relaxed text-[var(--text-muted)]">
                      {os.note}
                    </p>
                  </div>

                  <div className="mt-4 border-t border-[var(--border-default)] pt-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      Candidate Versions
                    </p>
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {os.versions.map((version) => (
                        <li
                          key={version}
                          className="rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] px-2 py-0.5 text-xs font-mono text-[var(--text-secondary)]"
                        >
                          {version}
                        </li>
                      ))}
                    </ul>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <div
          role="note"
          className="mx-auto mt-8 flex max-w-3xl items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] px-4 py-3 text-xs text-[var(--color-warning)] sm:text-sm"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Pre-Launch Note:</strong> Linux OS templates listed above are proposed
            options, and Windows Server licensing and available versions must be confirmed
            before production launch.
          </span>
        </div>
      </Container>
    </section>
  );
}
