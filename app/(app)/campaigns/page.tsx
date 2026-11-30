import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { saveCampaign } from "@/actions/marketing";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { BarList } from "@/components/ui/bar-list";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { FormDialog } from "@/components/ui/form-dialog";
import { KpiTile, TargetBar } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { can } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { campaignFunnels } from "@/lib/data/campaigns";
import { flatParams } from "@/lib/data/enquiries";
import { getLookups } from "@/lib/data/lookups";
import { sum } from "@/lib/data/series";
import { dateInputValue, fmtMonth, fmtShortDate, monthKey, parseMonthKey, startOfMonth } from "@/lib/dates";
import { db } from "@/lib/db";
import { campaignFields } from "@/lib/form-fields";
import { inr, inrCompact, pct } from "@/lib/format";
import type { Prisma } from "@/lib/generated/prisma/client";
import { CampaignStatus } from "@/lib/generated/prisma/enums";
import { CAMPAIGN_STATUS_LABEL, CAMPAIGN_STATUS_TONE, options } from "@/lib/labels";
import { costPer } from "@/lib/metrics";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Campaigns" };

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = flatParams(await searchParams);
  const now = new Date();
  const month = parseMonthKey(params.month) ?? startOfMonth(now);
  const monthEnd = startOfMonth(month, 1);
  const canEdit = can(user.role, "campaigns.write");

  // An activity belongs to a month if it runs during any part of it.
  const where: Prisma.CampaignWhereInput = { goLiveDate: { lt: monthEnd }, OR: [{ endDate: { gte: month } }, { endDate: null, goLiveDate: { gte: month } }] };
  if (params.stream) where.stream = params.stream;
  if (params.head) where.budgetHead = params.head;
  if (params.status && params.status in CampaignStatus) where.status = params.status as CampaignStatus;
  if (params.owner === "me") where.ownerId = user.id;
  else if (params.owner) where.ownerId = params.owner;
  const q = params.q?.trim();
  if (q) where.AND = [{ OR: [{ name: { contains: q, mode: "insensitive" } }, { code: { contains: q, mode: "insensitive" } }] }];

  const [lookups, settings, campaigns, funnelOf] = await Promise.all([
    getLookups(),
    getSettings(),
    db().campaign.findMany({ where, orderBy: [{ stream: "asc" }, { goLiveDate: "asc" }], include: { owner: { select: { name: true } }, specialty: { select: { name: true } } } }),
    // What the month's activities produced during this month.
    campaignFunnels({ createdAt: { gte: month, lt: monthEnd } }),
  ]);
  const rows = campaigns.map((c) => ({ ...c, funnel: funnelOf(c.id) }));
  const counted = rows.filter((c) => c.status !== "CANCELLED" && c.status !== "GATED");
  const budget = sum(counted, (c) => c.budget);
  const spend = sum(counted, (c) => c.actualSpend);
  const enquiries = sum(rows, (c) => c.funnel.enquiries);
  const walkIns = sum(rows, (c) => c.funnel.walkedIn);
  // Cost per enquiry counts only the activities meant to bring enquiries in; brand and PR spend
  // has no enquiry target and would otherwise swamp the figure.
  const demandSpend = sum(counted.filter((c) => c.targetEnquiries != null || c.funnel.enquiries > 0), (c) => c.actualSpend);
  const byStream = [...new Set(counted.map((c) => c.stream))].map((stream) => ({ label: stream, value: sum(counted.filter((c) => c.stream === stream), (c) => c.budget) })).sort((a, b) => b.value - a.value);
  const fields = campaignFields({ owners: lookups.ownerOptions, specialties: lookups.specialtyOptions, streams: settings.campaignStreams, budgetHeads: settings.budgetHeads });
  const monthHref = (offset: number) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v && k !== "month") p.set(k, v);
    p.set("month", monthKey(startOfMonth(month, offset)));
    return `/campaigns?${p}`;
  };

  return (
    <>
      <PageHeader kicker="Marketing" title="Campaigns" sub="The activity plan: what is running, what it costs, and what it brought in.">
        <Link href={`/api/export/campaigns?month=${monthKey(month)}`} className={buttonClass("outline", "md")} prefetch={false}>
          <Download size={16} aria-hidden /> Export
        </Link>
        {canEdit && (
          <FormDialog title="New activity" description="A code is generated for landing pages and forms, so enquiries can be attributed." triggerLabel="New activity" triggerVariant="primary" triggerSize="md" triggerIcon="plus" action={saveCampaign} fields={fields} values={{ status: "PROPOSED", ownerId: user.id, goLiveDate: dateInputValue(month > now ? month : now), budget: 0, actualSpend: 0 }} submitLabel="Create activity" />
        )}
      </PageHeader>

      <div className="mb-4 flex items-center gap-2">
        <Link href={monthHref(-1)} className={buttonClass("outline", "sm", "px-2")} aria-label="Previous month">
          <ChevronLeft size={16} aria-hidden />
        </Link>
        <p className="min-w-28 text-center text-[15px] font-semibold text-navy">{fmtMonth(month)}</p>
        <Link href={monthHref(1)} className={buttonClass("outline", "sm", "px-2")} aria-label="Next month">
          <ChevronRight size={16} aria-hidden />
        </Link>
        {monthKey(month) !== monthKey(now) && (
          <Link href="/campaigns" className="ml-1 text-[13px] font-semibold text-blue-ink hover:underline">
            This month
          </Link>
        )}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Planned budget" value={inrCompact(budget)} sub={`${counted.length} activities, excluding gated`} />
        <KpiTile label="Spent so far" value={inrCompact(spend)} foot={<TargetBar actual={spend} target={budget || null} label={inrCompact(budget)} />} />
        <KpiTile label="Enquiries attributed" value={enquiries.toLocaleString("en-IN")} sub={`${pct(walkIns, enquiries)} walked in`} />
        <KpiTile label="Cost per enquiry" value={inr(costPer(demandSpend, enquiries))} sub={`${inr(costPer(demandSpend, walkIns))} per walk-in · demand activities only`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="min-w-0">
          <FilterBar
            searchPlaceholder="Activity or code"
            filters={[
              { name: "stream", label: "Stream", options: settings.campaignStreams.map((v) => ({ value: v, label: v })) },
              { name: "head", label: "Budget head", options: settings.budgetHeads.map((v) => ({ value: v, label: v })) },
              { name: "status", label: "Status", options: options(CAMPAIGN_STATUS_LABEL) },
              { name: "owner", label: "Owner", options: [{ value: "me", label: "Me" }, ...lookups.ownerOptions] },
            ]}
          />
          {rows.length === 0 ? (
            <EmptyState title="No activities in this month" hint="Clear a filter, or plan one." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Activity</Th>
                  <Th>Status</Th>
                  <Th right>Budget</Th>
                  <Th right>Spent</Th>
                  <Th right>Enquiries</Th>
                  <Th right>Walked in</Th>
                  <Th right>Cost / enquiry</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <Tr key={c.id}>
                    <Td>
                      <Link href={`/campaigns/${c.id}`} className="font-semibold text-navy hover:underline">
                        {c.name}
                      </Link>
                      <p className="text-xs text-ink-3">
                        {c.stream} · {c.budgetHead}
                      </p>
                      <p className="text-xs text-ink-3">
                        {fmtShortDate(c.goLiveDate)}
                        {c.endDate && ` – ${fmtShortDate(c.endDate)}`} · {c.owner?.name ?? "No owner"}
                      </p>
                    </Td>
                    <Td>
                      <Badge tone={CAMPAIGN_STATUS_TONE[c.status]}>{CAMPAIGN_STATUS_LABEL[c.status]}</Badge>
                    </Td>
                    <Td right>{inrCompact(c.budget)}</Td>
                    <Td right>
                      <span className={c.actualSpend > c.budget ? "font-semibold text-crimson" : undefined}>{c.actualSpend ? inrCompact(c.actualSpend) : "—"}</span>
                    </Td>
                    <Td right>
                      {c.funnel.enquiries || "—"}
                      {c.targetEnquiries ? <span className="text-xs text-ink-3"> / {c.targetEnquiries}</span> : null}
                    </Td>
                    <Td right>{c.funnel.enquiries ? `${c.funnel.walkedIn} · ${pct(c.funnel.walkedIn, c.funnel.enquiries)}` : "—"}</Td>
                    <Td right>{c.funnel.enquiries ? inr(costPer(c.actualSpend, c.funnel.enquiries)) : "—"}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        <Card className="self-start">
          <CardHeader title="Budget by stream" hint={fmtMonth(month)} />
          <CardBody>
            <BarList items={byStream.map((s) => ({ ...s, display: inrCompact(s.value), note: pct(s.value, budget) }))} />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
