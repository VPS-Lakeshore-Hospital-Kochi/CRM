import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { startOfMonth } from "@/lib/dates";
import { classifyDoctor, type DoctorClass } from "@/lib/metrics";
import { getSettings } from "@/lib/settings";

export type DoctorStats = { avgPerMonth: number; thisMonth: number; klass: DoctorClass };

const NONE: DoctorStats = { avgPerMonth: 0, thisMonth: 0, klass: "UNCLASSIFIED" };

/**
 * Referral counts and class for every referring doctor, in two grouped queries.
 *
 * The class is the average over the last completed months (the classification window), so it
 * does not swing during the current, incomplete month.
 */
export const getDoctorStats = cache(async (): Promise<{ get: (id: string) => DoctorStats; window: number }> => {
  const settings = await getSettings();
  const now = new Date();
  const monthStart = startOfMonth(now);
  const windowStart = startOfMonth(now, -settings.classWindowMonths);
  const [windowed, current] = await Promise.all([
    db().enquiry.groupBy({ by: ["referrerId"], where: { referrerId: { not: null }, createdAt: { gte: windowStart, lt: monthStart } }, _count: { _all: true } }),
    db().enquiry.groupBy({ by: ["referrerId"], where: { referrerId: { not: null }, createdAt: { gte: monthStart } }, _count: { _all: true } }),
  ]);
  const map = new Map<string, DoctorStats>();
  for (const row of windowed) {
    const avgPerMonth = row._count._all / settings.classWindowMonths;
    map.set(row.referrerId!, { avgPerMonth, thisMonth: 0, klass: classifyDoctor(avgPerMonth, settings.classThresholds) });
  }
  for (const row of current) {
    const existing = map.get(row.referrerId!) ?? { ...NONE };
    map.set(row.referrerId!, { ...existing, thisMonth: row._count._all });
  }
  return { get: (id) => map.get(id) ?? NONE, window: settings.classWindowMonths };
});
