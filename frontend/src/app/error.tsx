"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Avoid logging sensitive details; record digest/message only in development.
    if (process.env.NODE_ENV === "development") {
      console.error("Route error boundary triggered:", error.message);
    }
  }, [error]);

  return (
    <section className="py-16 sm:py-24">
      <Container size="sm">
        <ErrorMessage
          title="Something went wrong while rendering this page"
          message="An unexpected interface error occurred. You can retry loading this section or return to the homepage."
          action={
            <div className="flex flex-wrap gap-3">
              <Button variant="primary" size="sm" onClick={reset}>
                Try again
              </Button>
              <Link href="/" className={buttonClasses({ variant: "outline", size: "sm" })}>
                Return Home
              </Link>
            </div>
          }
        />
      </Container>
    </section>
  );
}
