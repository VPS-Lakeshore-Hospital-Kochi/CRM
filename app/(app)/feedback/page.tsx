import type { Metadata } from "next";
import Link from "next/link";
import { recordFollowUp } from "@/actions/feedback";
import { Badge, type Tone } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TrendChart } from "@/components/ui/charts";
import { FilterBar } from "@/components/ui/filter-bar";
import { FormDialog } from "@/components/ui/form-dialog";
import { KpiTile } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { can } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { flatParams } from "@/lib/data/enquiries";
import { getLookups } from "@/lib/data/lookups";
import { bucketByMonth } from "@/lib/data/series";
import { DAY_MS, fmtDate, fmtRelativeDay, lastMonths } from "@/lib/dates";
import { db } from "@/lib/db";
import { pct } from "@/lib/format";
import type { Prisma } from "@/lib/generated/prisma/client";
import { npsBand, npsOf } from "@/lib/metrics";

export const metadata: Metadata = { title: "Feedback" };

const PAGE_SIZE = 20;
const BAND: Record<string, { label: string; tone: Tone }> = { PROMOTER: { label: "Promoter", tone: "good" }, PASSIVE: { label: "Passive", tone: "neutral" }, DETRACTOR: { label: "Detractor", tone: "crit" } };
const VIEWS = [
  { key: "follow-up", label: "Needs a call back" },
  { key: "answered", label: "All answers" },
  { key: "waiting", label: "Not yet answered" },
];
const signed = (n: number | null) => (n == null ? "—" : n > 0 ? `+${n}` : String(n));

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = flatParams(await searchParams);
  const now = new Date();
  const page = Math.max(1, Number(params.page) || 1);
  const view = VIEWS.some((v) => v.key === params.view) ? params.view! : "follow-up";
  const months = lastMonths(now, 6);
  const since = new Date(now.getTime() - 90 * DAY_MS);
  const canAct = can(user.role, "enquiries.write");

  // A detractor who has not been called back. Promoters and passives need no follow-up.
  const needsFollowUp: Prisma.FeedbackWhereInput = { submittedAt: { not: null }, score: { lte: 6 }, followedUpAt: null };
  const where: Prisma.FeedbackWhereInput = view === "follow-up" ? needsFollowUp : view === "waiting" ? { submittedAt: null } : { submittedAt: { not: null } };
  if (params.specialty) where.specialtyId = params.specialty;
  if (params.touchpoint) where.touchpoint = params.touchpoint;
  if (params.band === "PROMOTER") where.score = { gte: 9 };
  if (params.band === "PASSIVE") where.score = { gte: 7, lte: 8 };
  if (params.band === "DETRACTOR" && view !== "follow-up") where.score = { lte: 6 };

  const [lookups, answered, requested90, followUpCount, waitingCount, total, rows] = await Promise.all([
    getLookups(),
    db().feedback.findMany({ where: { submittedAt: { gte: months[0] } }, select: { score: true, submittedAt: true, specialtyId: true, touchpoint: true } }),
    db().feedback.count({ where: { createdAt: { gte: since } } }),
    db().feedback.count({ where: needsFollowUp }),
    db().feedback.count({ where: { submittedAt: null } }),
    db().feedback.count({ where }),
    db().feedback.findMany({
      where,
      orderBy: view === "waiting" ? { createdAt: "desc" } : { submittedAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { patient: { select: { id: true, name: true, mobile: true } }, enquiry: { select: { id: true, name: true } }, specialty: { select: { name: true } } },
    }),
  ]);
  const recent = answered.filter((a) => a.submittedAt! >= since);
  const nps = npsOf(recent.map((a) => a.score!));
  const trend = bucketByMonth(answered, months, (a) => a.submittedAt).map((b) => ({ label: b.label, nps: npsOf(b.rows.map((r) => r.score!)).score, responses: b.rows.length }));
  const bySpecialty = lookups.specialtyOptions
    .map((s) => ({ name: s.label, ...npsOf(recent.filter((a) => a.specialtyId === s.value).map((a) => a.score!)) }))
    .filter((s) => s.responses >= 5)
    .sort((a, b) => (a.score ?? 0) - (b.score ?? 0));
  const touchpoints = [...new Set(answered.map((a) => a.touchpoint))].sort();
  const href = (key: string) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v && k !== "page" && k !== "view") p.set(k, v);
    if (key !== "follow-up") p.set("view", key);
    const s = p.toString();
    return s ? `/feedback?${s}` : "/feedback";
  };

  return (
    <>
      <PageHeader kicker="Marketing" title="Feedback" sub="What patients say after a visit, and who is owed a call back. Request feedback from a patient's or an enquiry's page." />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Net Promoter Score, 90 days" value={signed(nps.score)} sub={`${nps.responses} answers`} tone={nps.score == null ? "default" : nps.score >= 50 ? "good" : nps.score >= 20 ? "warn" : "crit"} />
        <KpiTile label="Promoters" value={pct(nps.promoters, nps.responses)} sub={`${pct(nps.detractors, nps.responses)} detractors · ${pct(nps.passives, nps.responses)} passive`} />
        <KpiTile label="Answered" value={pct(recent.length, requested90)} sub={`${recent.length} of ${requested90} asked in 90 days`} />
        <KpiTile label="Unhappy, not yet called back" value={followUpCount} sub="Scored 6 or below" tone={followUpCount ? "crit" : "good"} href="/feedback" />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Net Promoter Score by month" hint="Share of promoters minus share of detractors" />
          <CardBody>
            <TrendChart data={trend.map((t) => ({ label: t.label, nps: t.nps }))} series={[{ key: "nps", label: "NPS", color: 1 }]} height={220} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="By speciality" hint="Last 90 days, lowest first; specialities with five or more answers" />
          {bySpecialty.length === 0 ? (
            <EmptyState title="Not enough answers yet" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Speciality</Th>
                  <Th right>Answers</Th>
                  <Th right>Promoters</Th>
                  <Th right>Detractors</Th>
                  <Th right>NPS</Th>
                </tr>
              </thead>
              <tbody>
                {bySpecialty.slice(0, 8).map((s) => (
                  <Tr key={s.name}>
                    <Td className="font-semibold">{s.name}</Td>
                    <Td right>{s.responses}</Td>
                    <Td right>{pct(s.promoters, s.responses)}</Td>
                    <Td right>{pct(s.detractors, s.responses)}</Td>
                    <Td right className={`font-semibold ${(s.score ?? 0) >= 50 ? "text-good" : (s.score ?? 0) >= 20 ? "text-warn" : "text-crit"}`}>{signed(s.score)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      <Tabs current={view} tabs={VIEWS.map((v) => ({ ...v, href: href(v.key), count: v.key === "follow-up" ? followUpCount : v.key === "waiting" ? waitingCount : undefined }))} />

      <Card>
        <FilterBar
          filters={[
            { name: "specialty", label: "Speciality", options: lookups.specialtyOptions },
            { name: "touchpoint", label: "Asked after", options: touchpoints.map((t) => ({ value: t, label: t })) },
            ...(view === "answered" ? [{ name: "band", label: "Any score", options: Object.entries(BAND).map(([value, b]) => ({ value, label: `${b.label}s` })) }] : []),
          ]}
        />
        {total === 0 ? (
          <EmptyState title={view === "follow-up" ? "No one is waiting for a call back" : view === "waiting" ? "Every request has been answered" : "No answers match"} hint={view === "follow-up" ? "Every patient who scored 6 or below has been followed up." : undefined} />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Patient</Th>
                  <Th>Asked after</Th>
                  {view !== "waiting" && <Th>Score</Th>}
                  {view !== "waiting" && <Th>What they said</Th>}
                  <Th>{view === "waiting" ? "Asked" : "Answered"}</Th>
                  {view !== "waiting" && <Th>Call back</Th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const band = r.score != null ? BAND[npsBand(r.score)] : null;
                  const who = r.patient?.name ?? r.enquiry?.name ?? "—";
                  return (
                    <Tr key={r.id}>
                      <Td>
                        {r.patient ? (
                          <Link href={`/patients/${r.patient.id}`} className="font-semibold text-navy hover:underline">
                            {who}
                          </Link>
                        ) : r.enquiry ? (
                          <Link href={`/enquiries/${r.enquiry.id}`} className="font-semibold text-navy hover:underline">
                            {who}
                          </Link>
                        ) : (
                          who
                        )}
                        {r.mayContact && r.patient?.mobile && <p className="num text-xs text-ink-3">{r.patient.mobile}</p>}
                      </Td>
                      <Td>
                        <p>{r.touchpoint}</p>
                        <p className="text-xs text-ink-3">{r.specialty?.name}</p>
                      </Td>
                      {view !== "waiting" && (
                        <Td className="whitespace-nowrap">
                          <span className="num mr-2 text-base font-semibold">{r.score}</span>
                          {band && <Badge tone={band.tone}>{band.label}</Badge>}
                        </Td>
                      )}
                      {view !== "waiting" && <Td><p className="max-w-[24rem] text-[13px] text-ink-2">{r.comment ?? "—"}</p></Td>}
                      <Td className="whitespace-nowrap">{fmtRelativeDay(view === "waiting" ? r.createdAt : r.submittedAt, now)}</Td>
                      {view !== "waiting" && (
                        <Td>
                          {r.followedUpAt ? (
                            <>
                              <p className="text-ink-2">Done {fmtDate(r.followedUpAt)}</p>
                              {r.followUpNote && <p className="max-w-[16rem] truncate text-xs text-ink-3">{r.followUpNote}</p>}
                            </>
                          ) : r.score != null && r.score <= 6 ? (
                            <span className="flex flex-wrap items-center gap-2">
                              {!r.mayContact && <span className="text-xs text-ink-3">Did not ask to be called</span>}
                              {canAct && <FormDialog title={`Call back: ${who}`} description={r.mayContact ? "The patient agreed to be called about this." : "The patient did not tick the box to be called. Record what was done instead."} triggerLabel="Record" triggerVariant="soft" action={recordFollowUp} fields={[{ name: "followUpNote", label: "What was said or done", type: "textarea", required: true }]} hidden={{ id: r.id }} submitLabel="Save" />}
                            </span>
                          ) : (
                            <span className="text-ink-3">—</span>
                          )}
                        </Td>
                      )}
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} params={params} basePath="/feedback" />
          </>
        )}
      </Card>
    </>
  );
}
