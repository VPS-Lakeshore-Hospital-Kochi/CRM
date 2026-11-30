import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { saveCampaign } from "@/actions/marketing";
import { Badge } from "@/components/ui/badge";
import { BarList, Funnel } from "@/components/ui/bar-list";
import { Card, CardBody, CardHeader, DetailList } from "@/components/ui/card";
import { FormDialog } from "@/components/ui/form-dialog";
import { KpiTile, TargetBar } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { can } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { campaignFunnels } from "@/lib/data/campaigns";
import { getLookups } from "@/lib/data/lookups";
import { fmtDate, fmtRelativeDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { campaignFields, formValues } from "@/lib/form-fields";
import { inr, inrCompact, pct } from "@/lib/format";
import { CAMPAIGN_STATUS_LABEL, CAMPAIGN_STATUS_TONE, EVENT_TYPE_LABEL, SOURCE_LABEL, STAGE_LABEL, STAGE_TONE } from "@/lib/labels";
import { costPer } from "@/lib/metrics";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Campaign" };

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const campaign = await db().campaign.findUnique({ where: { id }, include: { owner: true, specialty: true, events: { orderBy: { date: "asc" } } } });
  if (!campaign) notFound();
  const now = new Date();
  const [lookups, settings, funnelOf, bySource, recent] = await Promise.all([
    getLookups(),
    getSettings(),
    campaignFunnels({ campaignId: id }),
    db().enquiry.groupBy({ by: ["source"], where: { campaignId: id }, _count: { _all: true } }),
    db().enquiry.findMany({ where: { campaignId: id }, orderBy: { createdAt: "desc" }, take: 10, include: { owner: { select: { name: true } } } }),
  ]);
  const funnel = funnelOf(id);
  // A stream or budget head retired from the settings is still offered on the activities that use it.
  const fields = campaignFields({
    owners: lookups.ownerOptions,
    specialties: lookups.specialtyOptions,
    streams: [...new Set([...settings.campaignStreams, campaign.stream])],
    budgetHeads: [...new Set([...settings.budgetHeads, campaign.budgetHead])],
  });

  return (
    <>
      <PageHeader
        back={{ href: "/campaigns", label: "Campaigns" }}
        title={campaign.name}
        sub={
          <>
            <Badge tone={CAMPAIGN_STATUS_TONE[campaign.status]}>{CAMPAIGN_STATUS_LABEL[campaign.status]}</Badge>
            <span>
              {campaign.stream} · {campaign.budgetHead}
            </span>
            <span className="num rounded-md bg-neutral-bg px-1.5 py-0.5 text-xs text-ink-2">Code {campaign.code}</span>
          </>
        }
      >
        {can(user.role, "campaigns.write") && (
          <FormDialog title="Edit activity" triggerLabel="Edit" triggerVariant="primary" triggerSize="md" triggerIcon="pencil" action={saveCampaign} fields={fields} values={formValues(fields, campaign)} hidden={{ id: campaign.id }} />
        )}
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Enquiries" value={funnel.enquiries.toLocaleString("en-IN")} foot={<TargetBar actual={funnel.enquiries} target={campaign.targetEnquiries} />} sub={campaign.targetEnquiries ? undefined : "No target set"} />
        <KpiTile label="Walked in" value={funnel.walkedIn.toLocaleString("en-IN")} foot={<TargetBar actual={funnel.walkedIn} target={campaign.targetWalkIns} />} sub={campaign.targetWalkIns ? undefined : `${pct(funnel.walkedIn, funnel.enquiries)} of enquiries`} />
        <KpiTile label="Spent" value={inrCompact(campaign.actualSpend)} foot={<TargetBar actual={campaign.actualSpend} target={campaign.budget || null} label={`${inrCompact(campaign.budget)} budget`} />} />
        <KpiTile label="Cost per enquiry" value={inr(costPer(campaign.actualSpend, funnel.enquiries))} sub={`${inr(costPer(campaign.actualSpend, funnel.walkedIn))} per walk-in`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="What it produced" hint={funnel.revenue ? `${inrCompact(funnel.revenue)} billed to patients it brought in` : "Enquiries attributed to this activity"} />
            <CardBody>
              {funnel.enquiries === 0 ? (
                <p className="py-4 text-center text-[13px] text-ink-3">
                  No enquiries attributed yet. Enquiries arriving with the code <span className="num font-semibold text-ink">{campaign.code}</span> are counted here.
                </p>
              ) : (
                <Funnel
                  steps={[
                    { label: "Enquiries", value: funnel.enquiries },
                    { label: "Connected", value: funnel.connected },
                    { label: "Walked in", value: funnel.walkedIn },
                    { label: "Admitted", value: funnel.admitted },
                  ]}
                />
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Latest enquiries" count={funnel.enquiries}>
              <Link href={`/enquiries?campaign=${campaign.id}`} className="text-[13px] font-semibold text-blue-ink hover:underline">
                See all
              </Link>
            </CardHeader>
            {recent.length === 0 ? (
              <EmptyState title="None yet" />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Person</Th>
                    <Th>Source</Th>
                    <Th>Stage</Th>
                    <Th>Owner</Th>
                    <Th>Received</Th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((e) => (
                    <Tr key={e.id}>
                      <Td>
                        <Link href={`/enquiries/${e.id}`} className="font-semibold text-navy hover:underline">
                          {e.name}
                        </Link>
                        <p className="max-w-[15rem] truncate text-xs text-ink-3">{e.interest ?? e.ref}</p>
                      </Td>
                      <Td>{SOURCE_LABEL[e.source]}</Td>
                      <Td>
                        <Badge tone={STAGE_TONE[e.stage]}>{STAGE_LABEL[e.stage]}</Badge>
                      </Td>
                      <Td>{e.owner?.name ?? "—"}</Td>
                      <Td className="whitespace-nowrap">{fmtRelativeDay(e.createdAt, now)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Plan" />
            <CardBody>
              <DetailList
                items={[
                  { label: "Go-live", value: fmtDate(campaign.goLiveDate) },
                  { label: "Ends", value: fmtDate(campaign.endDate) },
                  { label: "Preparation starts", value: fmtDate(campaign.prepStartDate) },
                  { label: "Owner", value: campaign.owner?.name },
                  { label: "Department", value: campaign.specialty?.name ?? "Hospital-wide" },
                  { label: "Channels", value: campaign.channel },
                ]}
              />
              {campaign.kpiTarget && (
                <div className="mt-4">
                  <p className="text-xs text-ink-3">KPI / target</p>
                  <p className="mt-0.5 text-sm">{campaign.kpiTarget}</p>
                </div>
              )}
              {campaign.executionDetail && (
                <div className="mt-4">
                  <p className="text-xs text-ink-3">Execution detail</p>
                  <p className="mt-0.5 whitespace-pre-line text-[13px] text-ink-2">{campaign.executionDetail}</p>
                </div>
              )}
              {campaign.resultNote && (
                <div className="mt-4 rounded-xl bg-shell/70 p-3">
                  <p className="text-xs font-semibold text-ink-2">Result against KPI</p>
                  <p className="mt-0.5 whitespace-pre-line text-[13px]">{campaign.resultNote}</p>
                </div>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Where the enquiries came from" />
            <CardBody>
              <BarList items={bySource.map((s) => ({ label: SOURCE_LABEL[s.source], value: s._count._all })).sort((a, b) => b.value - a.value)} empty="No enquiries yet." />
            </CardBody>
          </Card>
          {campaign.events.length > 0 && (
            <Card>
              <CardHeader title="Events under this activity" count={campaign.events.length} />
              <ul className="divide-y divide-line">
                {campaign.events.map((ev) => (
                  <li key={ev.id} className="px-4 py-2.5 sm:px-5">
                    <Link href={`/events/${ev.id}`} className="text-sm font-semibold text-navy hover:underline">
                      {ev.name}
                    </Link>
                    <p className="text-xs text-ink-3">
                      {EVENT_TYPE_LABEL[ev.type]} · {fmtDate(ev.date)}
                      {ev.attendeeCount != null && ` · ${ev.attendeeCount} attended`}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
