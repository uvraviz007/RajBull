import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { ProductSvg } from "@/components/illustrations/ProductSvg";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/Card";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";

const PRODUCT_CATEGORIES = [
  {
    category: "linux" as const,
    badge: "Open-Source Compute",
    title: "Linux VPS",
    description:
      "Suitable for developers, web applications, databases, and Linux workloads with full SSH administrative access.",
    highlights: [
      "Ubuntu, Debian, AlmaLinux, Rocky Linux & CentOS Stream (Proposed)",
      "Ideal for Node.js, Python, Docker, Nginx, and PostgreSQL stacks",
      "Clean monthly INR pricing tiers",
    ],
    href: "/linux-vps",
    buttonLabel: "Explore Linux Plans",
  },
  {
    category: "windows" as const,
    badge: "Remote Desktop Ready",
    title: "Windows VPS",
    description:
      "Suitable for Windows-based applications and compatible remote desktop workloads.",
    highlights: [
      "Windows Server options (licensing & versions pending pre-launch confirmation)",
      "Built for RDP access, .NET services, and Windows tooling",
      "Manual owner-verified provisioning workflow",
    ],
    href: "/windows-vps",
    buttonLabel: "Explore Windows Plans",
  },
];

/**
 * Homepage Section 4: Linux VPS & Windows VPS product comparison cards.
 */
export function ProductCategoriesSection() {
  return (
    <section className="py-16 sm:py-20">
      <Container>
        <SectionHeading
          eyebrow="Product Families"
          title="Choose the Operating Environment Your Stack Requires"
          description="Dedicated virtual server lines tailored for Linux engineering stacks and Windows desktop or enterprise workloads."
        />

        <div className="mt-12 grid gap-8 lg:grid-cols-2">
          {PRODUCT_CATEGORIES.map((product) => (
            <Card key={product.category} variant="elevated" className="flex flex-col">
              <CardHeader className="space-y-4">
                <ProductSvg category={product.category} />
                <div>
                  <Badge
                    variant={product.category === "linux" ? "primary" : "secondary"}
                    size="sm"
                  >
                    {product.badge}
                  </Badge>
                  <h3 className="mt-3 text-2xl font-bold text-[var(--color-primary)]">
                    {product.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {product.description}
                  </p>
                </div>
              </CardHeader>

              <CardContent className="flex-1">
                <ul className="space-y-2.5 text-sm text-[var(--text-secondary)]">
                  {product.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-highlight)]"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>

              <CardFooter>
                <Link
                  href={product.href}
                  className={buttonClasses({
                    variant: product.category === "linux" ? "primary" : "secondary",
                    size: "md",
                    fullWidth: true,
                  })}
                >
                  <span>{product.buttonLabel}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardFooter>
            </Card>
          ))}
        </div>
      </Container>
    </section>
  );
}
