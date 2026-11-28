import type { FaqItem } from "@/types/vps";

export const faqs: FaqItem[] = [
  {
    id: "what-is-vps",
    category: "general",
    question: "What is VPS hosting?",
    answer:
      "A Virtual Private Server (VPS) provides dedicated virtualized compute resources—such as vCPU, RAM, and storage—isolated from other tenants on physical server hardware. You get full administrative control over your operating system and installed software.",
  },
  {
    id: "linux-vs-windows",
    category: "general",
    question: "What is the difference between Linux and Windows VPS?",
    answer:
      "Linux VPS runs distributions such as Ubuntu, Debian, AlmaLinux, or Rocky Linux and is commonly managed via SSH for web applications, APIs, and databases. Windows VPS runs Windows Server and is suited for Windows-native software, .NET frameworks, and Remote Desktop (RDP) workflows.",
  },
  {
    id: "how-to-purchase",
    category: "general",
    question: "How do I purchase a VPS?",
    answer:
      "Select a Linux or Windows plan from the Pricing or product pages, review your chosen operating system and monthly summary on the checkout review page, and complete your order once account authentication and Razorpay checkout are enabled in upcoming platform phases.",
  },
  {
    id: "how-activated",
    category: "general",
    question: "How will my VPS be activated?",
    answer:
      "Orders on RAJBULL VPS are provisioned manually by the platform administrator after order verification and payment confirmation. Because provisioning is manual rather than instant, activation details are delivered to your client dashboard once setup is completed.",
  },
  {
    id: "can-upgrade",
    category: "general",
    question: "Can I upgrade my VPS plan?",
    answer:
      "Flexible plan tiers are part of the platform roadmap. Exact upgrade workflows, eligibility, and billing adjustments are being finalized and will be documented prior to production launch.",
  },
  {
    id: "how-renewals",
    category: "general",
    question: "How do VPS renewals work?",
    answer:
      "Plans are structured around clear monthly billing cycles. Renewal schedules, reminder notifications, and billing terms will be managed through the upcoming client dashboard and finalized policy documentation.",
  },
  {
    id: "payment-methods",
    category: "general",
    question: "Which payment methods will be available?",
    answer:
      "RAJBULL VPS plans to integrate Razorpay for INR (₹) payments in an upcoming phase. Supported payment methods will follow the enabled Razorpay checkout configuration at launch.",
  },
  {
    id: "linux-ssh-access",
    category: "linux",
    question: "How will I access my Linux VPS after provisioning?",
    answer:
      "Once your Linux VPS is manually provisioned, connection details (such as IP address and initial access credentials) will be made available through your client dashboard so you can connect via SSH.",
  },
  {
    id: "linux-os-selection",
    category: "linux",
    question: "Which Linux distributions are planned?",
    answer:
      "Proposed Linux options include Ubuntu, Debian, AlmaLinux, Rocky Linux, and CentOS Stream. Final supported templates and version tags will be confirmed before production launch.",
  },
  {
    id: "windows-rdp-access",
    category: "windows",
    question: "How will I connect to a Windows VPS?",
    answer:
      "After manual provisioning is complete, Windows VPS servers are accessed using standard Remote Desktop Protocol (RDP) clients with the server details provided in your client dashboard.",
  },
  {
    id: "windows-licensing",
    category: "windows",
    question: "Is Windows Server licensing included in sample pricing?",
    answer:
      "No. Sample Windows VPS prices shown during development are placeholders only. Windows Server edition availability and licensing terms must be confirmed before production launch.",
  },
];

export function getFaqsByCategory(category: FaqItem["category"] | "all" = "general"): FaqItem[] {
  if (category === "all") return faqs;
  return faqs.filter((item) => item.category === category);
}
