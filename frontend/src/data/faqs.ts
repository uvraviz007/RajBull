import type { FaqItem } from "@/types/vps";

export const faqs: FaqItem[] = [
  {
    id: "what-is-vps",
    category: "general",
    question: "What is VPS hosting?",
    answer:
      "A Virtual Private Server (VPS) provides dedicated virtualized compute resources, such as vCPU, RAM, and storage, isolated from other tenants on physical server hardware. You get full administrative control over your operating system and installed software.",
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
      "Select a Linux or Windows plan from the Pricing or product pages, choose your operating system and billing cycle, sign in with a verified customer account, confirm your order, and complete INR payment through Razorpay Checkout.",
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
      "Once your server is active, your dashboard shows eligible higher-tier upgrade options and server-calculated upgrade quotes so you can evaluate resource jumps before requesting migration.",
  },
  {
    id: "how-renewals",
    category: "general",
    question: "How do VPS renewals work?",
    answer:
      "Plans are structured around clear Monthly, Quarterly, Half-Yearly, and Yearly billing cycles tracked through Subscriptions in your client dashboard.",
  },
  {
    id: "payment-methods",
    category: "general",
    question: "Which payment methods will be available?",
    answer:
      "RAJBULL VPS integrates Razorpay for INR (₹) payments. Available payment methods depend on the active Razorpay checkout configuration.",
  },
  {
    id: "linux-ssh-access",
    category: "linux",
    question: "How will I access my Linux VPS after provisioning?",
    answer:
      "Once your Linux VPS is manually provisioned, the IP address, SSH port, username, and a one-time encrypted credential reveal action become available inside your client dashboard.",
  },
  {
    id: "linux-os-selection",
    category: "linux",
    question: "Which Linux distributions are available?",
    answer:
      "Active Linux distributions are loaded live from the RAJBULL VPS catalog during plan configuration, including supported releases of Ubuntu, Debian, AlmaLinux, and Rocky Linux.",
  },
  {
    id: "windows-rdp-access",
    category: "windows",
    question: "How will I connect to a Windows VPS?",
    answer:
      "After manual provisioning is complete, Windows VPS servers are accessed using Remote Desktop Protocol (RDP) on your assigned IP and port using the one-time credentials revealed inside your client dashboard.",
  },
  {
    id: "windows-licensing",
    category: "windows",
    question: "How is Windows Server licensing priced?",
    answer:
      "Any applicable OS license modifier is shown transparently in INR (₹) when you select a Windows Server edition during plan configuration and included in your immutable order quote before payment.",
  },
];

export function getFaqsByCategory(category: FaqItem["category"] | "all" = "general"): FaqItem[] {
  if (category === "all") return faqs;
  return faqs.filter((item) => item.category === category);
}
