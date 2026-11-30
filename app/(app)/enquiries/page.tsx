import type { Metadata } from "next";
import Link from "next/link";
import { Download, LayoutList, SquareKanban } from "lucide-react";
import { saveEnquiry, setEnquiryStage } from "@/actions/enquiries";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { FormDialog } from "@/components/ui/form-dialog";
import { KpiTile } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { StageBoard, type BoardColumn } from "@/components/ui/stage-board";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { can } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { PERIOD_OPTIONS, enquiryWhere, flatParams } from "@/lib/data/enquiries";
import { getAccountOptions, getCampaignOptions, getDoctorOptions, getLookups } from "@/lib/data/lookups";
import { fmtDateTime, fmtRelativeDay, startOfDay, startOfMonth } from "@/lib/dates";
import { db } from "@/lib/db";
import { enquiryFields } from "@/lib/form-fields";
import { pct } from "@/lib/format";
import { SOURCE_LABEL, STAGE_LABEL, STAGE_TONE, VERTICAL_LABEL, options } from "@/lib/labels";
import { STAGE_PATH, responseState } from "@/lib/metrics";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Enquiries" };

const PAGE_SIZE = 25;

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = flatParams(await searchParams);
  const now = new Date();
  const board = params.view === "board";
  const page = Math.max(1, Number(params.page) || 1);
  const where = enquiryWhere(params, user.id, now);
  const canEdit = can(user.role, "enquiries.write");

  const [lookups, settings, campaigns, doctors, accounts] = await Promise.all([getLookups(), getSettings(), getCampaignOptions(), getDoctorOptions(), getAccountOptions()]);
  const targetFor = (country: string) => (country === "India" ? settings.responseHours : settings.responseHoursInternational);
  const monthStart = startOfMonth(now);

  const [newOpen, apptsToday, month] = await Promise.all([
    db().enquiry.findMany({ where: { stage: "NEW" }, select: { stage: true, createdAt: true, connectedAt: true, country: true } }),
    db().enquiry.count({ where: { appointmentAt: { gte: startOfDay(now), lt: startOfDay(now, 1) } } }),
    db().enquiry.aggregate({ where: { createdAt: { gte: monthStart } }, _count: { _all: true, connectedAt: true, walkedInAt: true } }),
  ]);
  const breached = newOpen.filter((e) => responseState(e, now, targetFor(e.country)) === "BREACHED").length;

  const filters = [
    { name: "stage", label: "Stage", options: [{ value: "OPEN", label: "All open" }, ...options(STAGE_LABEL)] },
    { name: "period", label: "Received", options: PERIOD_OPTIONS },
    { name: "vertical", label: "Vertical", options: options(VERTICAL_LABEL) },
    { name: "source", label: "Source", options: options(SOURCE_LABEL) },
    { name: "specialty", label: "Speciality", options: lookups.specialtyOptions },
    { name: "owner", label: "Owner", options: [{ value: "me", label: "Me" }, { value: "none", label: "Unassigned" }, ...lookups.ownerOptions] },
  ];
  const query = (extra: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...extra })) if (v && k !== "page") q.set(k, v);
    const s = q.toString();
    return s ? `?${s}` : "";
  };

  return (
    <>
      <PageHeader kicker="Patients" title="Enquiries" sub="Everyone who has asked about care, from first contact to admission.">
        <Link href={`/api/export/enquiries${query({ view: undefined })}`} className={buttonClass("outline", "md")} prefetch={false}>
          <Download size={16} aria-hidden /> Export
        </Link>
        {canEdit && (
          <FormDialog
            title="New enquiry"
            description="Capture it now; the details can be completed after the first call."
            triggerLabel="New enquiry"
            triggerVariant="primary"
            triggerSize="md"
            triggerIcon="plus"
            action={saveEnquiry}
            fields={enquiryFields({ owners: lookups.ownerOptions, specialties: lookups.specialtyOptions, campaigns, doctors, accounts })}
            values={{ vertical: user.vertical ?? "BRAND", source: "CALL_CENTRE", country: "India", ownerId: user.id }}
            submitLabel="Create enquiry"
          />
        )}
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="New, not yet answered" value={newOpen.length} sub="Waiting for a first call" tone={newOpen.length ? "accent" : "default"} href="/enquiries?stage=NEW" />
        <KpiTile label="Past response target" value={breached} sub={`Target ${settings.responseHours} h · international ${settings.responseHoursInternational} h`} tone={breached ? "crit" : "good"} href="/enquiries?stage=NEW" />
        <KpiTile label="Appointments today" value={apptsToday} sub="Booked for today" />
        <KpiTile
          label="This month"
          value={month._count._all.toLocaleString("en-IN")}
          sub={`${pct(month._count.connectedAt, month._count._all)} connected · ${pct(month._count.walkedInAt, month._count._all)} walked in`}
        />
      </div>

      <Card>
        <FilterBar filters={filters} searchPlaceholder="Name, mobile or reference">
          <div className="flex rounded-full border border-line-strong p-0.5" role="group" aria-label="View">
            <Link href={`/enquiries${query({ view: undefined })}`} aria-current={!board ? "true" : undefined} className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] ${!board ? "bg-navy font-semibold text-white" : "text-ink-2"}`}>
              <LayoutList size={14} aria-hidden /> List
            </Link>
            <Link href={`/enquiries${query({ view: "board" })}`} aria-current={board ? "true" : undefined} className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] ${board ? "bg-navy font-semibold text-white" : "text-ink-2"}`}>
              <SquareKanban size={14} aria-hidden /> Board
            </Link>
          </div>
        </FilterBar>
        {board ? <Board where={where} now={now} canEdit={canEdit} targetFor={targetFor} hasPeriod={Boolean(params.period)} /> : <List where={where} now={now} page={page} params={params} targetFor={targetFor} />}
      </Card>
    </>
  );
}

type Where = ReturnType<typeof enquiryWhere>;

async function List({ where, now, page, params, targetFor }: { where: Where; now: Date; page: number; params: Record<string, string | undefined>; targetFor: (country: string) => number }) {
  const [total, rows] = await Promise.all([
    db().enquiry.count({ where }),
    db().enquiry.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { owner: { select: { name: true } }, specialty: { select: { name: true } }, campaign: { select: { name: true } }, referrer: { select: { name: true } } },
    }),
  ]);
  if (total === 0) return <EmptyState title="No enquiries match" hint="Try clearing a filter, or widen the period." />;
  return (
    <>
      <Table>
        <thead>
          <tr>
            <Th>Person</Th>
            <Th>Asked about</Th>
            <Th>Source</Th>
            <Th>Stage</Th>
            <Th>Owner</Th>
            <Th>Received</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => {
            const late = responseState(e, now, targetFor(e.country)) === "BREACHED";
            return (
              <Tr key={e.id}>
                <Td>
                  <Link href={`/enquiries/${e.id}`} className="font-semibold text-navy hover:underline">
                    {e.name}
                  </Link>
                  <p className="num text-xs text-ink-3">
                    {e.ref} · {e.mobile ?? e.email ?? "no contact"}
                  </p>
                </Td>
                <Td>
                  <p className="max-w-[16rem] truncate">{e.interest ?? "—"}</p>
                  <p className="text-xs text-ink-3">{e.specialty?.name ?? "No speciality"}</p>
                </Td>
                <Td>
                  <p>{SOURCE_LABEL[e.source]}</p>
                  <p className="max-w-[14rem] truncate text-xs text-ink-3">{e.referrer?.name ?? e.campaign?.name ?? VERTICAL_LABEL[e.vertical]}</p>
                </Td>
                <Td>
                  <Badge tone={STAGE_TONE[e.stage]}>{STAGE_LABEL[e.stage]}</Badge>
                  {late && <Badge tone="crit" className="ml-1">Late</Badge>}
                </Td>
                <Td>{e.owner?.name ?? <span className="text-crimson">Unassigned</span>}</Td>
                <Td className="whitespace-nowrap">
                  <p>{fmtRelativeDay(e.createdAt, now)}</p>
                  <p className="text-xs text-ink-3">{fmtDateTime(e.createdAt)}</p>
                </Td>
              </Tr>
            );
          })}
        </tbody>
      </Table>
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} params={params} basePath="/enquiries" />
    </>
  );
}

const BOARD_LIMIT = 12;

async function Board({ where, now, canEdit, targetFor, hasPeriod }: { where: Where; now: Date; canEdit: boolean; targetFor: (country: string) => number; hasPeriod: boolean }) {
  // The board is a working view: without a period it shows the last 30 days, not all history.
  const scoped: Where = hasPeriod ? where : { AND: [where, { createdAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } }] };
  const columns: BoardColumn[] = await Promise.all(
    STAGE_PATH.map(async (stage) => {
      const stageWhere: Where = { AND: [scoped, { stage }] };
      const [total, rows] = await Promise.all([
        db().enquiry.count({ where: stageWhere }),
        db().enquiry.findMany({ where: stageWhere, orderBy: { createdAt: "desc" }, take: BOARD_LIMIT, include: { owner: { select: { name: true } } } }),
      ]);
      return {
        stage,
        label: STAGE_LABEL[stage],
        total,
        cards: rows.map((e) => ({
          id: e.id,
          href: `/enquiries/${e.id}`,
          title: e.name,
          sub: e.interest,
          foot: `${SOURCE_LABEL[e.source]} · ${e.owner?.name ?? "Unassigned"}`,
          side: fmtRelativeDay(e.createdAt, now),
          alert: responseState(e, now, targetFor(e.country)) === "BREACHED",
        })),
      };
    }),
  );
  return (
    <>
      <p className="px-4 pb-2 text-xs text-ink-3 sm:px-5">{hasPeriod ? "Filtered period." : "Last 30 days."} Drag a card to move it; lost enquiries are in the list view.</p>
      <StageBoard columns={columns} canEdit={canEdit} onMove={setEnquiryStage} />
    </>
  );
}
