import type { OperatingSystemOption } from "@/types/vps";

/**
 * Centralized operating system catalog (Phase 2 pre-launch listing).
 * Final image templates and licensing availability must be confirmed before production launch.
 */
export const operatingSystems: OperatingSystemOption[] = [
  {
    id: "ubuntu",
    name: "Ubuntu",
    family: "linux",
    versions: ["24.04 LTS (Proposed)", "22.04 LTS (Proposed)"],
    status: "Proposed",
    note: "Widely used Linux distribution for web apps, containers, and developer workloads.",
  },
  {
    id: "debian",
    name: "Debian",
    family: "linux",
    versions: ["12 Bookworm (Proposed)", "11 Bullseye (Proposed)"],
    status: "Proposed",
    note: "Stable, lightweight Linux environment favored for production services and databases.",
  },
  {
    id: "almalinux",
    name: "AlmaLinux",
    family: "linux",
    versions: ["9.x (Proposed)", "8.x (Proposed)"],
    status: "Proposed",
    note: "Enterprise-grade RHEL-compatible distribution suited for hosting panels and workloads.",
  },
  {
    id: "rocky-linux",
    name: "Rocky Linux",
    family: "linux",
    versions: ["9.x (Proposed)", "8.x (Proposed)"],
    status: "Proposed",
    note: "Community-supported enterprise Linux designed for predictable long-term deployments.",
  },
  {
    id: "centos-stream",
    name: "CentOS Stream",
    family: "linux",
    versions: ["9 Stream (Proposed)"],
    status: "Proposed",
    note: "Rolling-release enterprise Linux platform for compatible server applications.",
  },
  {
    id: "windows-server",
    name: "Windows Server",
    family: "windows",
    versions: ["2022 (Confirmation Required)", "2019 (Confirmation Required)"],
    status: "Confirmation Required",
    note: "Windows Server licensing terms and exact available editions must be confirmed prior to launch.",
  },
];

export function getOperatingSystemsByIds(ids: string[]): OperatingSystemOption[] {
  return operatingSystems.filter((os) => ids.includes(os.id));
}

export function getOperatingSystemsByFamily(family: "linux" | "windows"): OperatingSystemOption[] {
  return operatingSystems.filter((os) => os.family === family);
}
