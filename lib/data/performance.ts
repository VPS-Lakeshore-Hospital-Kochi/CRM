import "server-only";
import { IS_REFERRAL } from "@/lib/data/enquiries";
import { db } from "@/lib/db";
import { fmtMonthShort, monthKey, startOfMonth } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { TargetMetric, Vertical } from "@/lib/generated/prisma/enums";

export type Period = { from: Date; to: Date };

export const monthPeriod = (month: Date): Period => ({ from: startOfMonth(month), to: startOfMonth(month, 1) });

export type FunnelNumbers = {
  /** Enquiries received in the period, and how far those same enquiries have got. */
  enquiries: number;
  connected: number;
  cohortWalkIns: number;
  cohortAdmissions: number;
  /** Events that happened in the period, whenever the enquiry was received. */
  walkIns: number;
  admissions: number;
  revenue: number;
};

const inPeriod = (p: Period) => ({ gte: p.from, lt: p.to });

/** Revenue belongs to the month the patient was admitted or, for outpatients, seen. */
const revenueWhere = (p: Period): Prisma.EnquiryWhereInput => ({
  OR: [{ admittedAt: inPeriod(p) }, { admittedAt: null, walkedInAt: inPeriod(p) }],
});

/**
 * The funnel for a period.
 *
 * Two kinds of number sit side by side on purpose. Rates (connected %, walk-in %) follow the
 * enquiries received in the period — the scorecard's definition. Volumes against target
 * (walk-ins, admissions, revenue) count what happened in the period — the MIS's definition.
 */
export async function funnelFor(period: Period, where: Prisma.EnquiryWhereInput = {}): Promise<FunnelNumbers> {
  const [cohort, walkIns, admissions, revenue] = await Promise.all([
    db().enquiry.aggregate({ where: { AND: [where, { createdAt: inPeriod(period) }] }, _count: { _all: true, connectedAt: true, walkedInAt: true, admittedAt: true } }),
    db().enquiry.count({ where: { AND: [where, { walkedInAt: inPeriod(period) }] } }),
    db().enquiry.count({ where: { AND: [where, { admittedAt: inPeriod(period) }] } }),
    db().enquiry.aggregate({ where: { AND: [where, revenueWhere(period)] }, _sum: { revenue: true } }),
  ]);
  return {
    enquiries: cohort._count._all,
    connected: cohort._count.connectedAt,
    cohortWalkIns: cohort._count.walkedInAt,
    cohortAdmissions: cohort._count.admittedAt,
    walkIns,
    admissions,
    revenue: revenue._sum.revenue ?? 0,
  };
}

/** The same funnel for each of several months, oldest first, ready for a chart. */
export async function funnelByMonth(months: Date[], where: Prisma.EnquiryWhereInput = {}) {
  const rows = await Promise.all(months.map((m) => funnelFor(monthPeriod(m), where)));
  return months.map((month, i) => ({ month, key: monthKey(month), label: fmtMonthShort(month), ...rows[i] }));
}

/** Walk-ins, admissions and revenue in a period, split by vertical. */
export async function byVertical(period: Period): Promise<Record<Vertical, { walkIns: number; admissions: number; revenue: number; enquiries: number }>> {
  const [enquiries, walkIns, admissions, revenue] = await Promise.all([
    db().enquiry.groupBy({ by: ["vertical"], where: { createdAt: inPeriod(period) }, _count: { _all: true } }),
    db().enquiry.groupBy({ by: ["vertical"], where: { walkedInAt: inPeriod(period) }, _count: { _all: true } }),
    db().enquiry.groupBy({ by: ["vertical"], where: { admittedAt: inPeriod(period) }, _count: { _all: true } }),
    db().enquiry.groupBy({ by: ["vertical"], where: revenueWhere(period), _sum: { revenue: true } }),
  ]);
  const verticals: Vertical[] = ["REFERRAL", "CORPORATE", "INTERNATIONAL", "COMMUNITY", "BRAND"];
  return Object.fromEntries(
    verticals.map((v) => [
      v,
      {
        enquiries: enquiries.find((r) => r.vertical === v)?._count._all ?? 0,
        walkIns: walkIns.find((r) => r.vertical === v)?._count._all ?? 0,
        admissions: admissions.find((r) => r.vertical === v)?._count._all ?? 0,
        revenue: revenue.find((r) => r.vertical === v)?._sum.revenue ?? 0,
      },
    ]),
  ) as Record<Vertical, { walkIns: number; admissions: number; revenue: number; enquiries: number }>;
}

export type Targets = { get: (metric: TargetMetric, vertical?: Vertical | null) => number | null; revenueTotal: number | null };

/** A month's targets. Revenue is set per vertical; its total is their sum. */
export async function targetsFor(month: Date): Promise<Targets> {
  const rows = await db().target.findMany({ where: { month: startOfMonth(month) } });
  const revenue = rows.filter((r) => r.metric === "REVENUE");
  return {
    get: (metric, vertical = null) => rows.find((r) => r.metric === metric && r.vertical === vertical)?.value ?? null,
    revenueTotal: revenue.length ? revenue.reduce((sum, r) => sum + r.value, 0) : null,
  };
}

/** Things someone should act on, counted once for the home page and the navigation. */
export async function attentionCounts(now: Date, alertDays: number) {
  const today = new Date(now);
  const soon = new Date(now.getTime() + alertDays * 86_400_000);
  const partner = IS_REFERRAL;
  const [newEnquiries, unassigned, feedbackDue, urgent, expiring, lapsed, eventsOpen] = await Promise.all([
    db().enquiry.count({ where: { stage: "NEW" } }),
    db().enquiry.count({ where: { stage: { in: ["NEW", "CONNECTED"] }, ownerId: null } }),
    db().enquiry.count({ where: { AND: [partner, { walkedInAt: { not: null }, feedbackSentAt: null }] } }),
    db().enquiry.count({ where: { AND: [partner, { urgent: true, stage: { in: ["NEW", "CONNECTED", "APPOINTMENT"] } }] } }),
    db().agreement.count({ where: { status: "ACTIVE", renewedById: null, endDate: { gte: today, lte: soon } } }),
    db().agreement.count({ where: { status: "ACTIVE", renewedById: null, endDate: { lt: today } } }),
    db().event.count({ where: { status: "PLANNED", date: { lt: today } } }),
  ]);
  return { newEnquiries, unassigned, feedbackDue, urgent, expiring, lapsed, eventsOpen };
}

/**
 * Marketing's demand numbers for a period: what was spent on activities meant to bring in
 * enquiries (those with an enquiry target), and what those activities brought in. Brand, PR and
 * outdoor spend has no enquiry target and is left out, so cost per enquiry is not diluted by it.
 */
export async function demandFor(period: Period) {
  const range = inPeriod(period);
  const [spend, attributed] = await Promise.all([
    db().campaign.aggregate({ where: { goLiveDate: range, targetEnquiries: { not: null }, status: { notIn: ["CANCELLED", "GATED"] } }, _sum: { actualSpend: true } }),
    db().enquiry.aggregate({ where: { campaignId: { not: null }, createdAt: range }, _count: { _all: true, walkedInAt: true } }),
  ]);
  return { spend: spend._sum.actualSpend ?? 0, enquiries: attributed._count._all, walkIns: attributed._count.walkedInAt };
}
