import { ClipboardCheck, CreditCard, LayoutDashboard, Server } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";

const STEPS = [
  {
    step: "01",
    title: "Choose a VPS plan",
    description:
      "Compare Linux and Windows VPS plans in INR and select the vCPU, memory, storage, and OS configuration that fits your workload.",
    icon: <Server className="h-5 w-5" />,
  },
  {
    step: "02",
    title: "Complete your order and payment",
    description:
      "Review your order summary and submit payment once Razorpay checkout is enabled in an upcoming phase.",
    icon: <CreditCard className="h-5 w-5" />,
  },
  {
    step: "03",
    title: "Your VPS is manually provisioned",
    description:
      "After order verification, your server is provisioned manually by the RAJBULL VPS administrator—provisioning is not instant.",
    icon: <ClipboardCheck className="h-5 w-5" />,
  },
  {
    step: "04",
    title: "Access your VPS through the client dashboard",
    description:
      "Once setup is complete, connection details and billing records will be accessible in your client dashboard.",
    icon: <LayoutDashboard className="h-5 w-5" />,
  },
];

/**
 * Homepage Section 6: Four-step manual provisioning process.
 */
export function HowItWorksSection() {
  return (
    <section className="py-16 sm:py-20">
      <Container>
        <SectionHeading
          eyebrow="Provisioning Workflow"
          title="How RAJBULL VPS Works"
          description="A straightforward four-step order and manual provisioning workflow with clear expectations at every stage."
        />

        <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((item) => (
            <li
              key={item.step}
              className="relative flex flex-col rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-xs)]"
            >
              <div className="flex items-center justify-between">
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-primary-subtle)] text-[var(--color-primary)]"
                  aria-hidden="true"
                >
                  {item.icon}
                </div>
                <span className="font-heading text-2xl font-extrabold text-[var(--color-highlight)]">
                  {item.step}
                </span>
              </div>
              <h3 className="mt-5 text-lg font-bold text-[var(--text-primary)]">
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                {item.description}
              </p>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}
