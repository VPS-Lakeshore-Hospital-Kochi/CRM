import "server-only";
import { DAY_MS } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";

/** The filters of an outreach list, as they appear in the URL and are stored on a saved list. */
export type OutreachFilters = { specialty?: string; outcome?: string; within?: string; channel?: string; place?: string; abroad?: string };

export const OUTCOME_OPTIONS = [
  { value: "visited", label: "Visited the hospital" },
  { value: "admitted", label: "Were admitted" },
  { value: "not-visited", label: "Enquired but did not come" },
];
export const WITHIN_OPTIONS = [
  { value: "30", label: "In the last 30 days" },
  { value: "90", label: "In the last 90 days" },
  { value: "180", label: "In the last 6 months" },
  { value: "365", label: "In the last year" },
];
export const CHANNEL_OPTIONS = ["WhatsApp", "Phone", "SMS", "Email"].map((v) => ({ value: v, label: `Prefers ${v}` }));

const FILTER_KEYS = ["specialty", "outcome", "within", "channel", "place", "abroad"] as const;

/** Keeps only the known filters from a set of URL parameters or a stored list. */
export function pickFilters(source: Record<string, unknown>): OutreachFilters {
  const out: OutreachFilters = {};
  for (const key of FILTER_KEYS) {
    const value = source[key];
    if (typeof value === "string" && value) out[key] = value.slice(0, 120);
  }
  return out;
}

/**
 * The people an outreach list may contact, and the wider group its filters match.
 *
 * `contactable` is `matching` narrowed to those who have agreed to marketing and have not asked
 * to be left alone. That narrowing is not a filter anyone can remove: every list and every
 * export goes through `contactable`.
 */
export function outreachWhere(filters: OutreachFilters, now: Date): { matching: Prisma.PatientWhereInput; contactable: Prisma.PatientWhereInput } {
  const enquiry: Prisma.EnquiryWhereInput = {};
  if (filters.specialty) enquiry.specialtyId = filters.specialty;
  if (filters.outcome === "visited") enquiry.walkedInAt = { not: null };
  else if (filters.outcome === "admitted") enquiry.admittedAt = { not: null };
  else if (filters.outcome === "not-visited") enquiry.walkedInAt = null;
  const days = Number(filters.within);
  if ([30, 90, 180, 365].includes(days)) enquiry.createdAt = { gte: new Date(now.getTime() - days * DAY_MS) };

  const matching: Prisma.PatientWhereInput = {};
  if (Object.keys(enquiry).length) matching.enquiries = { some: enquiry };
  if (filters.channel) matching.preferredChannel = filters.channel;
  if (filters.place) matching.city = { contains: filters.place, mode: "insensitive" };
  if (filters.abroad === "yes") matching.country = { not: "India" };
  if (filters.abroad === "no") matching.country = "India";

  return { matching, contactable: { AND: [matching, { consentMarketing: true, doNotContact: false }] } };
}

/** A sentence describing a list's filters, for the saved-list card and the audit log. */
export function describeFilters(filters: OutreachFilters, specialtyName?: string): string {
  const parts: string[] = [];
  const outcome = OUTCOME_OPTIONS.find((o) => o.value === filters.outcome);
  if (outcome) parts.push(outcome.label.toLowerCase());
  if (filters.specialty) parts.push(specialtyName ? `for ${specialtyName}` : "for one speciality");
  const within = WITHIN_OPTIONS.find((o) => o.value === filters.within);
  if (within) parts.push(within.label.toLowerCase());
  if (filters.place) parts.push(`from ${filters.place}`);
  if (filters.abroad === "yes") parts.push("from outside India");
  if (filters.abroad === "no") parts.push("in India");
  if (filters.channel) parts.push(`who prefer ${filters.channel}`);
  return parts.length ? `Patients who ${parts.join(", ")}` : "All patients";
}
