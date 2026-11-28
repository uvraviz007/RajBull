import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <section className="py-12 sm:py-16" aria-label="Loading page content">
      <Container>
        <div className="space-y-6">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-12 w-full max-w-2xl" />
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        </div>
      </Container>
    </section>
  );
}
