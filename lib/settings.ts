import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { DEFAULT_CLASS_THRESHOLDS, type ClassThresholds } from "@/lib/metrics";

/** Everything an administrator can tune without a release. */
export type Settings = {
  campaignStreams: string[];
  budgetHeads: string[];
  classThresholds: ClassThresholds;
  /** Months of referrals averaged to classify a doctor. */
  classWindowMonths: number;
  /** An agreement shows as "expiring" this many days before its end date. */
  agreementAlertDays: number;
  /** First-response target for a new enquiry, in hours. */
  responseHours: number;
  responseHoursInternational: number;
  /** Referral doctors each executive is expected to meet in a month. */
  visitMonthlyTarget: number;
};

export const SETTING_DEFAULTS: Settings = {
  campaignStreams: [
    "Department of the month",
    "Clinic launch",
    "Health day",
    "Brand & reputation",
    "Always-on demand",
    "Referral & corporate",
    "International",
    "Community",
  ],
  budgetHeads: [
    "Performance digital",
    "Brand campaign & outdoor",
    "Reputation, PR & reviews",
    "Website, SEO & CRM",
    "Content",
    "Referral CMEs & doctor engagement",
    "Speciality packages & camps",
    "Clinic launches & events",
    "Conferences & sponsorships",
    "International",
    "Community",
    "Contingency",
  ],
  classThresholds: DEFAULT_CLASS_THRESHOLDS,
  classWindowMonths: 3,
  agreementAlertDays: 60,
  responseHours: 2,
  responseHoursInternational: 12,
  visitMonthlyTarget: 120,
};

/** Stored settings over the defaults. Looked up once per request. */
export const getSettings = cache(async (): Promise<Settings> => {
  const rows = await db().setting.findMany();
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { ...SETTING_DEFAULTS, ...(stored as Partial<Settings>) };
});

export async function saveSetting<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
  await db().setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}
