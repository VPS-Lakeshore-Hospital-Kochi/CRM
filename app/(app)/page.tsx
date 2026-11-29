import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ActivityTimeline } from "@/components/activity-timeline";
import { BarList, Funnel } from "@/components/ui/bar-list";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TrendChart } from "@/components/ui/charts";
import { KpiTile, TargetBar } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { worksRecords } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { attentionCounts, funnelByMonth, monthPeriod, targetsFor } from "@/lib/data/performance";
import { fmtMonth, fmtWeekday, istParts, lastMonths, startOfDay, startOfMonth } from "@/lib/dates";
import { db } from "@/lib/db";
import { inrCompact, pct } from "@/lib/format";
import { SOURCE_LABEL } from "@/lib/labels";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Home" };

export default async function HomePage() {
  const user = await requireUser();
  const now = new Date();
  const settings = await getSettings();
  const months = lastMonths(now, 6);
  const period = monthPeriod(now);
  const today = startOfDay(now);

  const [trend, targets, attention, sources, myPlanned, myOverdue, myVisits, staleCore] = await Promise.all([
    funnelByMonth(months),
    targetsFor(now),
    attentionCounts(now, settings.agreementAlertDays),
    db().enquiry.groupBy({ by: ["source"], where: { createdAt: { gte: period.from, lt: period.to } }, _count: { _all: true, walkedInAt: true } }),
    db().activity.findMany({
      where: { ownerId: user.id, status: "PLANNED", dueAt: { lt: startOfDay(now, 2) } },
      orderBy: { dueAt: "asc" },
      take: 6,
      include: { owner: { select: { name: true } } },
    }),
    db().activity.count({ where: { ownerId: user.id, status: "PLANNED", dueAt: { lt: today } } }),
    db().activity.count({ where: { ownerId: user.id, type: "VISIT", status: "DONE", completedAt: { gte: startOfMonth(now) } } }),
    db().contact.count({ where: { type: "DOCTOR", active: true, ownerId: user.id, OR: [{ lastVisitedAt: null }, { lastVisitedAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } }] } }),
  ]);
  const month = trend[trend.length - 1];
  const hour = istParts(now).hour;
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const fieldRole = user.role === "BD_EXECUTIVE" || user.role === "BD_MANAGER";

  const needs = [
    { label: "New enquiries waiting for a first call", count: attention.newEnquiries, href: "/enquiries?stage=NEW" },
    { label: "Open enquiries with no owner", count: attention.unassigned, href: "/enquiries?owner=none&stage=OPEN" },
    { label: "Urgent referrals still open", count: attention.urgent, href: "/referrals?view=urgent" },
    { label: "Referrers waiting to hear about their patient", count: attention.feedbackDue, href: "/referrals?view=feedback-due" },
    { label: `Agreements expiring within ${settings.agreementAlertDays} days`, count: attention.expiring, href: "/agreements" },
    { label: "Agreements lapsed and not renewed", count: attention.lapsed, href: "/agreements" },
    { label: "Past events with no outcome recorded", count: attention.eventsOpen, href: "/events?view=past" },
    { label: "My overdue visits and tasks", count: myOverdue, href: "/activities" },
  ].filter((n) => n.count > 0);

  return (
    <>
      <PageHeader kicker={fmtWeekday(now)} title={`${greeting}, ${user.name.split(" ")[0]}`} sub={`${fmtMonth(now)} so far, against the month's targets.`} />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Enquiries" value={month.enquiries.toLocaleString("en-IN")} foot={<TargetBar actual={month.enquiries} target={targets.get("ENQUIRIES")} />} href="/enquiries?period=month" />
        <KpiTile label="Walk-ins" value={month.walkIns.toLocaleString("en-IN")} foot={<TargetBar actual={month.walkIns} target={targets.get("WALK_INS")} />} />
        <KpiTile label="Admissions" value={month.admissions.toLocaleString("en-IN")} foot={<TargetBar actual={month.admissions} target={targets.get("ADMISSIONS")} />} />
        <KpiTile label="Billed, attributed" value={inrCompact(month.revenue)} foot={<TargetBar actual={month.revenue} target={targets.revenueTotal} label={inrCompact(targets.revenueTotal)} />} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Enquiries, walk-ins and admissions" hint="By month; the current month is still in progress" />
            <CardBody>
              <TrendChart
                kind="bar"
                data={trend.map((m) => ({ label: m.label, enquiries: m.enquiries, walkIns: m.walkIns, admissions: m.admissions }))}
                series={[
                  { key: "enquiries", label: "Enquiries", color: "muted" },
                  { key: "walkIns", label: "Walk-ins", color: 1 },
                  { key: "admissions", label: "Admissions", color: 2 },
                ]}
                height={250}
              />
            </CardBody>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader title="This month's funnel" hint="How far this month's enquiries have got" />
              <CardBody>
                <Funnel
                  steps={[
                    { label: "Enquiries", value: month.enquiries },
                    { label: "Connected", value: month.connected },
                    { label: "Walked in", value: month.cohortWalkIns },
                    { label: "Admitted", value: month.cohortAdmissions },
                  ]}
                />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Where enquiries came from" hint="This month, with the share that walked in" />
              <CardBody>
                <BarList
                  items={sources
                    .map((s) => ({ label: SOURCE_LABEL[s.source], value: s._count._all, note: `${pct(s._count.walkedInAt, s._count._all)} in`, href: `/enquiries?period=month&source=${s.source}` }))
                    .sort((a, b) => b.value - a.value)
                    .slice(0, 7)}
                />
              </CardBody>
            </Card>
          </div>
        </div>

        {/* On a phone, what needs doing comes before the charts. */}
        <div className="space-y-4 max-lg:order-first">
          <Card>
            <CardHeader title="Needs attention" count={needs.length} />
            {needs.length === 0 ? (
              <p className="px-5 py-8 text-center text-[13px] text-ink-3">Nothing is waiting. </p>
            ) : (
              <ul className="divide-y divide-line">
                {needs.map((n) => (
                  <li key={n.label}>
                    <Link href={n.href} className="flex items-center gap-3 px-4 py-3 hover:bg-shell/50 sm:px-5">
                      <span className="num w-10 shrink-0 text-right text-xl font-light text-crimson">{n.count}</span>
                      <span className="flex-1 text-[13.5px] text-ink">{n.label}</span>
                      <ArrowRight size={15} className="shrink-0 text-ink-3" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {fieldRole && (
            <div className="grid grid-cols-2 gap-3">
              <KpiTile label="My visits this month" value={myVisits} foot={user.role === "BD_EXECUTIVE" ? <TargetBar actual={myVisits} target={settings.visitMonthlyTarget} /> : undefined} href="/activities" />
              <KpiTile label="My doctors not met in 30 days" value={staleCore} tone={staleCore ? "accent" : "good"} href="/doctors?owner=me&visit=stale" />
            </div>
          )}

          <Card>
            <CardHeader title="My next items">
              <Link href="/activities" className="text-[13px] font-semibold text-blue-ink hover:underline">
                My day
              </Link>
            </CardHeader>
            <ActivityTimeline readOnly={!worksRecords(user.role)} items={myPlanned} now={now} empty="Nothing planned for today or tomorrow." />
          </Card>
        </div>
      </div>
    </>
  );
}
