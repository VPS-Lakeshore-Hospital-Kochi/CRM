import "server-only";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";

export type CampaignFunnel = { enquiries: number; connected: number; walkedIn: number; admitted: number; revenue: number };

const EMPTY: CampaignFunnel = { enquiries: 0, connected: 0, walkedIn: 0, admitted: 0, revenue: 0 };

/** What each campaign produced, in one grouped query. Counts are of enquiries attributed to it. */
export async function campaignFunnels(where: Prisma.EnquiryWhereInput = {}): Promise<(id: string) => CampaignFunnel> {
  const rows = await db().enquiry.groupBy({
    by: ["campaignId"],
    where: { ...where, campaignId: { not: null } },
    _count: { _all: true, connectedAt: true, walkedInAt: true, admittedAt: true },
    _sum: { revenue: true },
  });
  const map = new Map(
    rows.map((r) => [r.campaignId!, { enquiries: r._count._all, connected: r._count.connectedAt, walkedIn: r._count.walkedInAt, admitted: r._count.admittedAt, revenue: r._sum.revenue ?? 0 }]),
  );
  return (id) => map.get(id) ?? EMPTY;
}
