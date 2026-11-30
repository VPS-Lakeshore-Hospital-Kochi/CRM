import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { BarList } from "@/components/ui/bar-list";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TrendChart } from "@/components/ui/charts";
import { cn } from "@/components/ui/cn";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { requireCapability } from "@/lib/auth/session";
import { getDoctorStats } from "@/lib/data/doctors";
import { flatParams } from "@/lib/data/enquiries";
import { byVertical, demandFor, funnelByMonth, funnelFor, monthPeriod, targetsFor, type Period } from "@/lib/data/performance";
import { sum } from "@/lib/data/series";
import { DAY_MS, fmtDate, fmtMonth, fmtMonthShort, lastMonths, monthKey, parseMonthKey, startOfMonth } from "@/lib/dates";
import { db } from "@/lib/db";
import { inr, inrCompact, num, pct } from "@/lib/format";
import type { TargetMetric, Vertical } from "@/lib/generated/prisma/enums";
import { AGREEMENT_TYPE_LABEL, CLASS_LABEL, CLASS_TONE, OPP_TYPE_LABEL, ROLE_LABEL, VERTICAL_LABEL } from "@/lib/labels";
import { CLASS_ORDER, achievement, achievementTone, costPer } from "@/lib/metrics";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Reports" };

const TABS = [
  { key: "mis", label: "Monthly MIS" },
  { key: "scorecard", label: "Marketing scorecard" },
  { key: "referrals", label: "Referral analysis" },
  { key: "team", label: "Team" },
];
const VERTICALS: Vertical[] = ["REFERRAL", "CORPORATE", "INTERNATIONAL", "COMMUNITY", "BRAND"];
const TONE_TEXT = { good: "text-good", warn: "text-warn", crit: "text-crit", neutral: "text-ink-3" } as const;
const TONE_BAR = { good: "bg-good", warn: "bg-series-4", crit: "bg-crimson", neutral: "bg-chart-muted" } as const;

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireCapability("reports.view");
  const params = flatParams(await searchParams);
  const now = new Date();
  const tab = TABS.some((t) => t.key === params.tab) ? params.tab! : "mis";
  const month = parseMonthKey(params.month) ?? startOfMonth(now);
  const current = monthKey(month) === monthKey(now);
  const href = (t: string, m: Date = month) => `/reports?tab=${t}${monthKey(m) === monthKey(now) ? "" : `&month=${monthKey(m)}`}`;

  return (
    <>
      <PageHeader kicker="Insight" title="Reports" sub="Built from what the teams record, so the monthly review needs no assembling.">
        <div className="flex items-center gap-2">
          <Link href={href(tab, startOfMonth(month, -1))} className={buttonClass("outline", "sm", "px-2")} aria-label="Previous month">
            <ChevronLeft size={16} aria-hidden />
          </Link>
          <p className="min-w-24 text-center text-sm font-semibold text-navy">{fmtMonth(month)}</p>
          {current ? (
            <span className={buttonClass("outline", "sm", "pointer-events-none px-2 opacity-40")}>
              <ChevronRight size={16} aria-hidden />
            </span>
          ) : (
            <Link href={href(tab, startOfMonth(month, 1))} className={buttonClass("outline", "sm", "px-2")} aria-label="Next month">
              <ChevronRight size={16} aria-hidden />
            </Link>
          )}
        </div>
      </PageHeader>
      <Tabs current={tab} tabs={TABS.map((t) => ({ ...t, href: href(t.key) }))} />
      {tab === "mis" && <Mis month={month} now={now} current={current} />}
      {tab === "scorecard" && <Scorecard month={month} />}
      {tab === "referrals" && <Referrals month={month} now={now} />}
      {tab === "team" && <Team month={month} />}
    </>
  );
}

/** One line of target against achievement, with a bar that makes the gap visible at a glance. */
function TargetRow({ label, actual, target, money, indent }: { label: string; actual: number; target: number | null; money?: boolean; indent?: boolean }) {
  const ratio = achievement(actual, target);
  const tone = achievementTone(ratio);
  const show = (n: number | null) => (n == null ? "—" : money ? inrCompact(n) : num(n));
  return (
    <Tr>
      <Td className={indent ? "pl-8 text-ink-2 sm:pl-10" : "font-semibold"}>{label}</Td>
      <Td right>{show(target)}</Td>
      <Td right className="font-semibold">
        {show(actual)}
      </Td>
      <Td right className={cn("font-semibold", TONE_TEXT[tone])}>
        {ratio == null ? "—" : `${Math.round(ratio * 100)}%`}
      </Td>
      <Td className="w-40">
        {ratio != null && (
          <div className="h-1.5 rounded-full bg-neutral-bg">
            <div className={cn("h-full rounded-full", TONE_BAR[tone])} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
          </div>
        )}
      </Td>
    </Tr>
  );
}

async function visitsAndEvents(period: Period) {
  const range = { gte: period.from, lt: period.to };
  const [visits, cmes, camps, spend] = await Promise.all([
    db().activity.count({ where: { type: "VISIT", status: "DONE", completedAt: range, contact: { type: "DOCTOR" } } }),
    db().event.count({ where: { type: "CME", status: { not: "CANCELLED" }, date: range } }),
    db().event.count({ where: { type: { in: ["MEDICAL_CAMP", "FIRST_AID_TRAINING"] }, status: { not: "CANCELLED" }, date: range } }),
    // Spend is attributed to the month an activity went live.
    db().campaign.aggregate({ where: { goLiveDate: range, status: { notIn: ["CANCELLED", "GATED"] } }, _sum: { actualSpend: true } }),
  ]);
  return { visits, cmes, camps, spend: spend._sum.actualSpend ?? 0 };
}

async function Mis({ month, now, current }: { month: Date; now: Date; current: boolean }) {
  const period = monthPeriod(month);
  const range = { gte: period.from, lt: period.to };
  const months = lastMonths(month, 6);
  const settings = await getSettings();
  const [funnel, verticals, targets, activity, wonTieups, newAgreements, intl, trend, execs, execVisits, responded] = await Promise.all([
    funnelFor(period),
    byVertical(period),
    targetsFor(month),
    visitsAndEvents(period),
    db().opportunity.findMany({ where: { stage: "WON", closedAt: range }, include: { account: { select: { id: true, name: true } }, owner: { select: { name: true } } } }),
    db().agreement.findMany({ where: { startDate: range, status: { not: "DRAFT" } }, orderBy: { startDate: "asc" }, include: { account: { select: { id: true, name: true } } } }),
    db().enquiry.count({ where: { vertical: "INTERNATIONAL", admittedAt: range } }),
    Promise.all(months.map((m) => byVertical(monthPeriod(m)))),
    db().user.findMany({ where: { active: true, role: "BD_EXECUTIVE", vertical: "REFERRAL" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db().activity.groupBy({ by: ["ownerId"], where: { type: "VISIT", status: "DONE", completedAt: range }, _count: { _all: true } }),
    db().enquiry.findMany({ where: { createdAt: range, connectedAt: { not: null } }, select: { createdAt: true, connectedAt: true, country: true } }),
  ]);
  const within = (international: boolean) => {
    const rows = responded.filter((e) => (e.country !== "India") === international);
    const hours = international ? settings.responseHoursInternational : settings.responseHours;
    return { total: rows.length, ok: rows.filter((e) => e.connectedAt!.getTime() - e.createdAt.getTime() <= hours * 3600_000).length, hours };
  };
  const domestic = within(false);
  const international = within(true);
  const footfall = months.map((m, i) => ({ label: fmtMonthShort(m), ...Object.fromEntries(VERTICALS.map((v) => [v, trend[i][v].walkIns])) }));

  return (
    <div className="space-y-4">
      {current && <p className="rounded-xl bg-info-bg px-4 py-2.5 text-[13px] text-info">This month is still in progress: {fmtDate(now)}. Achievement is against the full month&apos;s target.</p>}
      <Card>
        <CardHeader title="Target against achievement" hint={fmtMonth(month)} />
        <Table>
          <thead>
            <tr>
              <Th>Measure</Th>
              <Th right>Target</Th>
              <Th right>Achieved</Th>
              <Th right>%</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            <TargetRow label="Revenue, attributed" actual={funnel.revenue} target={targets.revenueTotal} money />
            {VERTICALS.map((v) => (
              <TargetRow key={v} label={VERTICAL_LABEL[v]} actual={verticals[v].revenue} target={targets.get("REVENUE", v)} money indent />
            ))}
            <TargetRow label="Enquiries" actual={funnel.enquiries} target={targets.get("ENQUIRIES")} />
            <TargetRow label="Walk-ins" actual={funnel.walkIns} target={targets.get("WALK_INS")} />
            <TargetRow label="Admissions" actual={funnel.admissions} target={targets.get("ADMISSIONS")} />
            <TargetRow label="International admissions" actual={intl} target={targets.get("INTERNATIONAL_ADMISSIONS")} />
            <TargetRow label="Referral doctors met (visits)" actual={activity.visits} target={targets.get("DOCTOR_VISITS")} />
            <TargetRow label="CMEs" actual={activity.cmes} target={targets.get("CMES")} />
            <TargetRow label="Camps and first-aid trainings" actual={activity.camps} target={targets.get("CAMPS")} />
            <TargetRow label="New tie-ups won" actual={wonTieups.length} target={targets.get("NEW_TIEUPS")} />
          </tbody>
        </Table>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Footfall by vertical" hint="Walk-ins a month, last six months" />
          <CardBody>
            <TrendChart kind="bar" stacked data={footfall} series={VERTICALS.map((v, i) => ({ key: v, label: VERTICAL_LABEL[v], color: (i + 1) as 1 | 2 | 3 | 4 | 5 }))} height={260} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Quality indicators" hint="As defined in the department's manual" />
          <Table>
            <thead>
              <tr>
                <Th>Indicator</Th>
                <Th right>Norm</Th>
                <Th right>{fmtMonthShort(month)}</Th>
              </tr>
            </thead>
            <tbody>
              {execs.map((u) => {
                const made = execVisits.find((v) => v.ownerId === u.id)?._count._all ?? 0;
                return (
                  <Tr key={u.id}>
                    <Td>Visits by {u.name}</Td>
                    <Td right>{settings.visitMonthlyTarget}</Td>
                    <Td right className={cn("font-semibold", TONE_TEXT[achievementTone(made / settings.visitMonthlyTarget)])}>
                      {made}
                    </Td>
                  </Tr>
                );
              })}
              <Tr>
                <Td>CMEs held</Td>
                <Td right>{targets.get("CMES") ?? "—"}</Td>
                <Td right className="font-semibold">{activity.cmes}</Td>
              </Tr>
              <Tr>
                <Td>Camps and first-aid trainings</Td>
                <Td right>{targets.get("CAMPS") ?? "—"}</Td>
                <Td right className="font-semibold">{activity.camps}</Td>
              </Tr>
              <Tr>
                <Td>International queries answered within {international.hours} h</Td>
                <Td right>100%</Td>
                <Td right className="font-semibold">{pct(international.ok, international.total)}</Td>
              </Tr>
              <Tr>
                <Td>Domestic enquiries answered within {domestic.hours} h</Td>
                <Td right>—</Td>
                <Td right className="font-semibold">{pct(domestic.ok, domestic.total)}</Td>
              </Tr>
            </tbody>
          </Table>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Tie-ups won" count={wonTieups.length} hint={fmtMonth(month)} />
          {wonTieups.length === 0 ? (
            <EmptyState title="None won this month" />
          ) : (
            <ul className="divide-y divide-line">
              {wonTieups.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                  <div className="min-w-0">
                    <Link href={`/tieups/${o.id}`} className="text-sm font-semibold text-navy hover:underline">
                      {o.name}
                    </Link>
                    <p className="text-xs text-ink-3">
                      {OPP_TYPE_LABEL[o.type]} · {o.owner?.name ?? "—"}
                    </p>
                  </div>
                  <span className="num shrink-0 text-sm font-semibold">{inrCompact(o.expectedValue)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Agreements starting" count={newAgreements.length} hint={`New and renewed, taking effect in ${fmtMonth(month)}`} />
          {newAgreements.length === 0 ? (
            <EmptyState title="None take effect this month" />
          ) : (
            <ul className="divide-y divide-line">
              {newAgreements.map((a) => (
                <li key={a.id} className="px-4 py-2.5 sm:px-5">
                  <Link href={`/accounts/${a.account.id}`} className="text-sm font-semibold text-navy hover:underline">
                    {a.title}
                  </Link>
                  <p className="text-xs text-ink-3">
                    {AGREEMENT_TYPE_LABEL[a.type]} · to {fmtDate(a.endDate)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

async function Scorecard({ month }: { month: Date }) {
  const months = lastMonths(month, 6);
  const [funnels, extras, demand, targets, referred, agreements] = await Promise.all([
    funnelByMonth(months),
    Promise.all(months.map((m) => visitsAndEvents(monthPeriod(m)))),
    Promise.all(months.map((m) => demandFor(monthPeriod(m)))),
    Promise.all(months.map((m) => targetsFor(m))),
    Promise.all(months.map((m) => db().enquiry.count({ where: { referrerId: { not: null }, createdAt: { gte: m, lt: startOfMonth(m, 1) } } }))),
    Promise.all(months.map((m) => db().agreement.count({ where: { status: "ACTIVE", startDate: { lt: startOfMonth(m, 1) }, endDate: { gte: m } } }))),
  ]);
  const intl = await Promise.all(months.map((m) => db().enquiry.count({ where: { vertical: "INTERNATIONAL", admittedAt: { gte: m, lt: startOfMonth(m, 1) } } })));

  type Row = { label: string; values: (string | number)[]; targets?: (number | null)[]; raw?: number[]; note?: string };
  const target = (metric: TargetMetric) => targets.map((t) => t.get(metric));
  const rows: Row[] = [
    { label: "Enquiries", values: funnels.map((f) => num(f.enquiries)), raw: funnels.map((f) => f.enquiries), targets: target("ENQUIRIES") },
    { label: "Connected", values: funnels.map((f) => pct(f.connected, f.enquiries)), note: "Share of the month's enquiries reached" },
    { label: "Walked in", values: funnels.map((f) => pct(f.cohortWalkIns, f.enquiries)), note: "Share of the month's enquiries who came" },
    { label: "Walk-ins", values: funnels.map((f) => num(f.walkIns)), raw: funnels.map((f) => f.walkIns), targets: target("WALK_INS") },
    { label: "Admissions", values: funnels.map((f) => num(f.admissions)), raw: funnels.map((f) => f.admissions), targets: target("ADMISSIONS") },
    { label: "Marketing spend", values: extras.map((e) => inrCompact(e.spend)), raw: extras.map((e) => e.spend), targets: target("MARKETING_SPEND"), note: "By the month an activity went live" },
    { label: "Campaign enquiries", values: demand.map((d) => num(d.enquiries)), note: "Attributed to a campaign" },
    { label: "Cost per enquiry", values: demand.map((d) => inr(costPer(d.spend, d.enquiries))), note: "Demand activities only: spend on activities with an enquiry target" },
    { label: "Cost per walk-in", values: demand.map((d) => inr(costPer(d.spend, d.walkIns))) },
    { label: "Referrer-tagged enquiries", values: funnels.map((f, i) => pct(referred[i], f.enquiries)), note: "Share that came through a named referrer" },
    { label: "Referral doctors met", values: extras.map((e) => num(e.visits)), raw: extras.map((e) => e.visits), targets: target("DOCTOR_VISITS") },
    { label: "Agreements in force", values: agreements.map((a) => num(a)) },
    { label: "International admissions", values: intl.map((n) => num(n)), raw: intl, targets: target("INTERNATIONAL_ADMISSIONS") },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Monthly scorecard" hint="Actual, with the target beneath where one is set" />
        <Table>
          <thead>
            <tr>
              <Th>Measure</Th>
              {months.map((m) => (
                <Th key={m.getTime()} right>
                  {fmtMonthShort(m)}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <Tr key={row.label}>
                <Td>
                  <p className="font-semibold">{row.label}</p>
                  {row.note && <p className="text-xs text-ink-3">{row.note}</p>}
                </Td>
                {row.values.map((value, i) => {
                  const t = row.targets?.[i] ?? null;
                  // Spend is the one measure where landing under target is the good outcome.
                  const ratio = t && row.raw ? row.raw[i] / t : null;
                  const tone = ratio == null ? "neutral" : row.label === "Marketing spend" ? (ratio <= 1.02 ? "good" : "crit") : achievementTone(ratio);
                  return (
                    <Td key={i} right>
                      <p className={cn("font-semibold", t ? TONE_TEXT[tone] : undefined)}>{value}</p>
                      {t != null && <p className="text-xs text-ink-3">of {row.label === "Marketing spend" ? inrCompact(t) : num(t)}</p>}
                    </Td>
                  );
                })}
              </Tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Connection and walk-in rates" hint="Share of each month's enquiries" />
          <CardBody>
            <TrendChart
              valueFormat="percent"
              data={funnels.map((f) => ({ label: f.label, connected: f.enquiries ? (f.connected / f.enquiries) * 100 : null, walkedIn: f.enquiries ? (f.cohortWalkIns / f.enquiries) * 100 : null }))}
              series={[{ key: "connected", label: "Connected", color: 1 }, { key: "walkedIn", label: "Walked in", color: 2 }]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Cost per enquiry" hint="Spend on demand activities divided by the enquiries they brought in" />
          <CardBody>
            <TrendChart valueFormat="inr" data={funnels.map((f, i) => ({ label: f.label, cpe: costPer(demand[i].spend, demand[i].enquiries) }))} series={[{ key: "cpe", label: "Cost per enquiry", color: 1 }]} />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

async function Referrals({ month, now }: { month: Date; now: Date }) {
  const period = monthPeriod(month);
  const windowStart = startOfMonth(month, -2);
  const [stats, doctors, grouped, territories, prior, recentReferrers] = await Promise.all([
    getDoctorStats(),
    db().contact.findMany({ where: { type: "DOCTOR", active: true }, select: { id: true, name: true, city: true, territoryId: true, lastVisitedAt: true, owner: { select: { name: true } } } }),
    db().enquiry.groupBy({ by: ["referrerId"], where: { referrerId: { not: null }, createdAt: { gte: windowStart, lt: period.to } }, _count: { _all: true, walkedInAt: true, admittedAt: true }, _sum: { revenue: true } }),
    db().territory.findMany({ orderBy: { sort: "asc" } }),
    db().enquiry.groupBy({ by: ["referrerId"], where: { referrerId: { not: null }, createdAt: { gte: new Date(now.getTime() - 180 * DAY_MS), lt: new Date(now.getTime() - 60 * DAY_MS) } }, _count: { _all: true } }),
    db().enquiry.groupBy({ by: ["referrerId"], where: { referrerId: { not: null }, createdAt: { gte: new Date(now.getTime() - 60 * DAY_MS) } }, _count: { _all: true } }),
  ]);
  const byId = new Map(doctors.map((d) => [d.id, d]));
  const classCounts = CLASS_ORDER.map((k) => ({ label: k === "UNCLASSIFIED" ? "Unclassified" : `Class ${CLASS_LABEL[k]}`, value: doctors.filter((d) => stats.get(d.id).klass === k).length, href: `/doctors?class=${k}` }));
  const top = grouped
    .filter((g) => byId.has(g.referrerId!))
    .sort((a, b) => b._count._all - a._count._all)
    .slice(0, 15);
  const byTerritory = territories
    .map((t) => {
      const ids = new Set(doctors.filter((d) => d.territoryId === t.id).map((d) => d.id));
      const rows = grouped.filter((g) => ids.has(g.referrerId!));
      return { name: t.name, doctors: ids.size, referred: sum(rows, (r) => r._count._all), arrived: sum(rows, (r) => r._count.walkedInAt), admitted: sum(rows, (r) => r._count.admittedAt), revenue: sum(rows, (r) => r._sum.revenue) };
    })
    .filter((t) => t.doctors > 0);
  // Dormant: referred in the four months before, nothing in the last two.
  const stillActive = new Set(recentReferrers.map((r) => r.referrerId));
  const dormant = prior
    .filter((p) => !stillActive.has(p.referrerId) && byId.has(p.referrerId!))
    .sort((a, b) => b._count._all - a._count._all)
    .slice(0, 12);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Card className="self-start">
          <CardHeader title="Doctors by class" hint={`Average referrals a month, last ${stats.window} completed months`} />
          <CardBody>
            <BarList items={classCounts} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="By territory" hint={`Three months to ${fmtMonth(month)}`} />
          <Table>
            <thead>
              <tr>
                <Th>Territory</Th>
                <Th right>Doctors</Th>
                <Th right>Referred</Th>
                <Th right>Arrived</Th>
                <Th right>Admitted</Th>
                <Th right>Billed</Th>
              </tr>
            </thead>
            <tbody>
              {byTerritory.map((t) => (
                <Tr key={t.name}>
                  <Td className="font-semibold">{t.name}</Td>
                  <Td right>{t.doctors}</Td>
                  <Td right>{t.referred}</Td>
                  <Td right>
                    {t.arrived} <span className="text-xs text-ink-3">{pct(t.arrived, t.referred)}</span>
                  </Td>
                  <Td right>{t.admitted}</Td>
                  <Td right>{inrCompact(t.revenue)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>

      <Card>
        <CardHeader title="Top referrers" hint={`Three months to ${fmtMonth(month)}`} />
        <Table>
          <thead>
            <tr>
              <Th>Doctor</Th>
              <Th>Class</Th>
              <Th right>Referred</Th>
              <Th right>Arrived</Th>
              <Th right>Admitted</Th>
              <Th right>Billed</Th>
              <Th>Owner</Th>
            </tr>
          </thead>
          <tbody>
            {top.map((g) => {
              const d = byId.get(g.referrerId!)!;
              const klass = stats.get(d.id).klass;
              return (
                <Tr key={d.id}>
                  <Td>
                    <Link href={`/doctors/${d.id}`} className="font-semibold text-navy hover:underline">
                      {d.name}
                    </Link>
                    <p className="text-xs text-ink-3">{d.city}</p>
                  </Td>
                  <Td>
                    <Badge tone={CLASS_TONE[klass]}>{CLASS_LABEL[klass]}</Badge>
                  </Td>
                  <Td right>{g._count._all}</Td>
                  <Td right>
                    {g._count.walkedInAt} <span className="text-xs text-ink-3">{pct(g._count.walkedInAt, g._count._all)}</span>
                  </Td>
                  <Td right>{g._count.admittedAt}</Td>
                  <Td right>{inrCompact(g._sum.revenue ?? 0)}</Td>
                  <Td>{d.owner?.name ?? "—"}</Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      </Card>

      <Card>
        <CardHeader title="Gone quiet" count={dormant.length} hint="Referred regularly earlier, nothing in the last 60 days" />
        {dormant.length === 0 ? (
          <EmptyState title="No one has gone quiet" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Doctor</Th>
                <Th right>Referred earlier</Th>
                <Th>Last met</Th>
                <Th>Owner</Th>
              </tr>
            </thead>
            <tbody>
              {dormant.map((p) => {
                const d = byId.get(p.referrerId!)!;
                return (
                  <Tr key={d.id}>
                    <Td>
                      <Link href={`/doctors/${d.id}`} className="font-semibold text-navy hover:underline">
                        {d.name}
                      </Link>
                      <p className="text-xs text-ink-3">{d.city}</p>
                    </Td>
                    <Td right>{p._count._all}</Td>
                    <Td>{d.lastVisitedAt ? fmtDate(d.lastVisitedAt) : "Never"}</Td>
                    <Td>{d.owner?.name ?? "—"}</Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}

async function Team({ month }: { month: Date }) {
  const period = monthPeriod(month);
  const range = { gte: period.from, lt: period.to };
  const [users, owned, visits, calls, pipeline] = await Promise.all([
    db().user.findMany({ where: { active: true, role: { notIn: ["LEADERSHIP", "ADMIN"] } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true, designation: true } }),
    db().enquiry.groupBy({ by: ["ownerId"], where: { createdAt: range, ownerId: { not: null } }, _count: { _all: true, connectedAt: true, walkedInAt: true, admittedAt: true }, _sum: { revenue: true } }),
    db().activity.groupBy({ by: ["ownerId"], where: { type: "VISIT", status: "DONE", completedAt: range }, _count: { _all: true } }),
    db().activity.groupBy({ by: ["ownerId"], where: { type: { in: ["CALL", "WHATSAPP", "EMAIL", "MEETING"] }, status: "DONE", completedAt: range }, _count: { _all: true } }),
    db().opportunity.groupBy({ by: ["ownerId"], where: { stage: { notIn: ["WON", "LOST"] }, ownerId: { not: null } }, _count: { _all: true }, _sum: { expectedValue: true } }),
  ]);
  const rows = users
    .map((u) => {
      const e = owned.find((r) => r.ownerId === u.id);
      return {
        ...u,
        enquiries: e?._count._all ?? 0,
        connected: e?._count.connectedAt ?? 0,
        walkedIn: e?._count.walkedInAt ?? 0,
        admitted: e?._count.admittedAt ?? 0,
        revenue: e?._sum.revenue ?? 0,
        visits: visits.find((r) => r.ownerId === u.id)?._count._all ?? 0,
        calls: calls.find((r) => r.ownerId === u.id)?._count._all ?? 0,
        pipeline: pipeline.find((r) => r.ownerId === u.id)?._sum.expectedValue ?? 0,
      };
    })
    .filter((r) => r.enquiries || r.visits || r.calls || r.pipeline)
    .sort((a, b) => b.enquiries - a.enquiries);

  return (
    <Card>
      <CardHeader title="By person" hint={`${fmtMonth(month)}: enquiries they own, and what they logged`} />
      {rows.length === 0 ? (
        <EmptyState title="Nothing recorded for this month" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Person</Th>
              <Th right>Enquiries</Th>
              <Th right>Connected</Th>
              <Th right>Walked in</Th>
              <Th right>Admitted</Th>
              <Th right>Billed</Th>
              <Th right>Visits</Th>
              <Th right>Calls &amp; meetings</Th>
              <Th right>Open tie-ups</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Tr key={r.id}>
                <Td>
                  <p className="font-semibold">{r.name}</p>
                  <p className="text-xs text-ink-3">{r.designation ?? ROLE_LABEL[r.role]}</p>
                </Td>
                <Td right>{r.enquiries || "—"}</Td>
                <Td right>{r.enquiries ? pct(r.connected, r.enquiries) : "—"}</Td>
                <Td right>{r.enquiries ? pct(r.walkedIn, r.enquiries) : "—"}</Td>
                <Td right>{r.admitted || "—"}</Td>
                <Td right>{r.revenue ? inrCompact(r.revenue) : "—"}</Td>
                <Td right>{r.visits || "—"}</Td>
                <Td right>{r.calls || "—"}</Td>
                <Td right>{r.pipeline ? inrCompact(r.pipeline) : "—"}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
