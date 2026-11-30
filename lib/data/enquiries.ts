import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { EnquirySource, EnquiryStage, Vertical, type AccountType } from "@/lib/generated/prisma/enums";
import { DAY_MS, startOfDay, startOfMonth } from "@/lib/dates";

export type EnquiryFilters = {
  q?: string;
  stage?: string;
  source?: string;
  vertical?: string;
  owner?: string;
  specialty?: string;
  period?: string;
  campaign?: string;
  referrer?: string;
  account?: string;
  /** Referrals only ("all"), or a slice of them: "feedback-due", "urgent", "portal". */
  referral?: string;
  /** The kind of partner the referral came through: a key of PARTNER_GROUPS. */
  partner?: string;
};

export const PERIOD_OPTIONS = [
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "90d", label: "Last 90 days" },
];

export function periodRange(period: string | undefined, now: Date): { gte?: Date; lt?: Date } | undefined {
  switch (period) {
    case "today":
      return { gte: startOfDay(now) };
    case "7d":
      return { gte: new Date(now.getTime() - 7 * DAY_MS) };
    case "month":
      return { gte: startOfMonth(now) };
    case "last-month":
      return { gte: startOfMonth(now, -1), lt: startOfMonth(now) };
    case "90d":
      return { gte: new Date(now.getTime() - 90 * DAY_MS) };
    default:
      return undefined;
  }
}

const isOneOf = <T extends Record<string, string>>(values: T, v: string | undefined): v is T[keyof T] => !!v && v in values;

/** Kinds of referring partner, and the account types each covers. */
export const PARTNER_GROUPS = {
  DOCTOR: { label: "Doctors", types: [] },
  CLINIC: { label: "Clinics & hospitals", types: ["HOSPITAL", "CLINIC", "NURSING_HOME", "DIAGNOSTIC_CENTRE", "AMBULANCE"] },
  PAYER: { label: "Insurers, TPAs & schemes", types: ["INSURER", "TPA", "GOVT_SCHEME"] },
  CORPORATE: { label: "Corporates & institutions", types: ["CORPORATE", "PSU", "BANK", "EDUCATIONAL", "GOVERNMENT"] },
  FACILITATOR: { label: "Facilitators & overseas partners", types: ["MVT_FACILITATOR", "INTERNATIONAL_PARTNER"] },
  COMMUNITY: { label: "Associations", types: ["ASSOCIATION"] },
} as const satisfies Record<string, { label: string; types: readonly AccountType[] }>;

/**
 * An enquiry that came through a partner: a named referrer, or an organisation that sent the
 * patient. An account alone is not enough — a camp hosted by an association is tied to that
 * account without being a referral from it — so the source has to say so too.
 */
export const IS_REFERRAL: Prisma.EnquiryWhereInput = {
  OR: [{ referrerId: { not: null } }, { accountId: { not: null }, source: { in: ["DOCTOR_REFERRAL", "CORPORATE", "INSURANCE", "FACILITATOR"] } }],
};

/** The Prisma filter for a set of list filters. Unknown values are ignored, never passed through. */
export function enquiryWhere(filters: EnquiryFilters, userId: string, now: Date): Prisma.EnquiryWhereInput {
  const and: Prisma.EnquiryWhereInput[] = [];
  if (filters.stage === "OPEN") and.push({ stage: { in: ["NEW", "CONNECTED", "APPOINTMENT"] } });
  else if (isOneOf(EnquiryStage, filters.stage)) and.push({ stage: filters.stage });
  if (isOneOf(EnquirySource, filters.source)) and.push({ source: filters.source });
  if (isOneOf(Vertical, filters.vertical)) and.push({ vertical: filters.vertical });
  if (filters.owner === "me") and.push({ ownerId: userId });
  else if (filters.owner === "none") and.push({ ownerId: null });
  else if (filters.owner) and.push({ ownerId: filters.owner });
  if (filters.specialty) and.push({ specialtyId: filters.specialty });
  if (filters.campaign) and.push({ campaignId: filters.campaign });
  if (filters.referrer) and.push({ referrerId: filters.referrer });
  if (filters.account) and.push({ accountId: filters.account });
  if (filters.referral) {
    and.push(IS_REFERRAL);
    if (filters.referral === "feedback-due") and.push({ walkedInAt: { not: null }, feedbackSentAt: null });
    if (filters.referral === "urgent") and.push({ urgent: true, stage: { in: ["NEW", "CONNECTED", "APPOINTMENT"] } });
    if (filters.referral === "portal") and.push({ channel: "PORTAL" });
  }
  if (filters.partner === "DOCTOR") and.push({ referrer: { type: "DOCTOR" } });
  else if (filters.partner && filters.partner in PARTNER_GROUPS) {
    and.push({ account: { type: { in: [...PARTNER_GROUPS[filters.partner as keyof typeof PARTNER_GROUPS].types] } } });
  }
  const range = periodRange(filters.period, now);
  if (range) and.push({ createdAt: range });
  const q = filters.q?.trim();
  if (q) {
    const digits = q.replace(/\D/g, "");
    and.push({
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { ref: { contains: q, mode: "insensitive" } },
        { interest: { contains: q, mode: "insensitive" } },
        ...(digits.length >= 4 ? [{ mobile: { contains: digits } }] : []),
      ],
    });
  }
  return and.length ? { AND: and } : {};
}

/** Reads a page's search parameters as plain strings (the first value when one is repeated). */
export function flatParams(params: Record<string, string | string[] | undefined>): Record<string, string | undefined> {
  return Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
}
