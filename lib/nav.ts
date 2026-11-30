import type { Capability } from "@/lib/auth/rbac";

export type NavItem = { href: string; label: string; icon: string; needs?: Capability };
export type NavGroup = { title: string | null; items: NavItem[] };

/** The sidebar. An item with `needs` is hidden from people who lack that capability. */
export const NAV: NavGroup[] = [
  { title: null, items: [{ href: "/", label: "Home", icon: "home" }] },
  {
    title: "Patients",
    items: [
      { href: "/enquiries", label: "Enquiries", icon: "inbox" },
      { href: "/patients", label: "Patients", icon: "users" },
    ],
  },
  {
    title: "Business development",
    items: [
      { href: "/doctors", label: "Referral doctors", icon: "stethoscope" },
      { href: "/referrals", label: "Referrals", icon: "repeat" },
      { href: "/accounts", label: "Accounts", icon: "building" },
      { href: "/tieups", label: "Tie-ups", icon: "handshake" },
      { href: "/agreements", label: "Agreements", icon: "file" },
      { href: "/activities", label: "Visits & tasks", icon: "calendar" },
    ],
  },
  {
    title: "Marketing",
    items: [
      { href: "/campaigns", label: "Campaigns", icon: "megaphone" },
      { href: "/events", label: "Events", icon: "ticket" },
      { href: "/outreach", label: "Outreach lists", icon: "send" },
      { href: "/feedback", label: "Feedback", icon: "smile" },
    ],
  },
  {
    title: "Insight",
    items: [
      { href: "/reports", label: "Reports", icon: "chart", needs: "reports.view" },
      { href: "/admin", label: "Administration", icon: "settings", needs: "admin" },
    ],
  },
];
