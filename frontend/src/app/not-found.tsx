import Link from "next/link";
import { ArrowLeft, ServerOff } from "lucide-react";
import { buttonClasses } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";

export default function NotFound() {
  return (
    <section className="py-20 sm:py-28">
      <Container size="sm">
        <div className="rounded-[var(--radius-2xl)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-8 text-center shadow-[var(--shadow-md)] sm:p-12">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-[var(--radius-full)] bg-[var(--color-primary-subtle)] text-[var(--color-primary)]">
            <ServerOff className="h-7 w-7" aria-hidden="true" />
          </div>
          <p className="text-sm font-bold uppercase tracking-wider text-[var(--color-highlight)]">
            404 — Page Not Found
          </p>
          <h1 className="mt-2 text-3xl font-extrabold text-[var(--color-primary)] sm:text-4xl">
            We couldn&apos;t find that page
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm text-[var(--text-muted)] sm:text-base">
            The route you requested does not exist or may have moved. Use the navigation
            below to return to RAJBULL VPS.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/" className={buttonClasses({ variant: "primary", size: "md" })}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to Home</span>
            </Link>
            <Link href="/pricing" className={buttonClasses({ variant: "outline", size: "md" })}>
              Explore VPS Plans
            </Link>
          </div>
        </div>
      </Container>
    </section>
  );
}
