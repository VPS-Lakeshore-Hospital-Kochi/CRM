import type { Role } from "@/lib/generated/prisma/enums";

/** What a signed-in person may change. Everyone signed in may read CRM records (see docs/PRD.md §6). */
export type Capability =
  | "enquiries.write"
  | "network.write"
  | "tieups.write"
  | "agreements.write"
  | "campaigns.write"
  | "events.write"
  | "reports.view"
  | "targets.write"
  | "admin";

const ALL: Capability[] = [
  "enquiries.write",
  "network.write",
  "tieups.write",
  "agreements.write",
  "campaigns.write",
  "events.write",
  "reports.view",
  "targets.write",
  "admin",
];

const MATRIX: Record<Role, Capability[]> = {
  ADMIN: ALL,
  LEADERSHIP: ["reports.view"],
  BD_HEAD: ALL.filter((c) => c !== "admin"),
  BD_MANAGER: ["enquiries.write", "network.write", "tieups.write", "agreements.write", "events.write", "reports.view"],
  BD_EXECUTIVE: ["enquiries.write", "network.write", "tieups.write", "events.write"],
  MARKETING_MANAGER: ["enquiries.write", "campaigns.write", "events.write", "reports.view", "targets.write"],
  MARKETING_EXECUTIVE: ["enquiries.write", "campaigns.write", "events.write"],
  ENQUIRY_DESK: ["enquiries.write"],
};

export function can(role: Role, capability: Capability): boolean {
  return MATRIX[role].includes(capability);
}

/** Whether a role works records at all (logs calls, sets tasks), as opposed to only reading. */
export function worksRecords(role: Role): boolean {
  return can(role, "enquiries.write") || can(role, "network.write") || can(role, "campaigns.write");
}

export function capabilitiesOf(role: Role): Capability[] {
  return MATRIX[role];
}
