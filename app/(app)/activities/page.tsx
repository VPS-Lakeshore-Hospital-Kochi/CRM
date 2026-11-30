import type { Metadata } from "next";
import Link from "next/link";
import { Download, Printer } from "lucide-react";
import { createTask, logVisit } from "@/actions/activities";
import { ActivityTimeline, type TimelineItem } from "@/components/activity-timeline";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { FormDialog } from "@/components/ui/form-dialog";
import { KpiTile, TargetBar } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { can, worksRecords } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { getDoctorStats } from "@/lib/data/doctors";
import { flatParams } from "@/lib/data/enquiries";
import { getAccountOptions, getLookups, getPeopleOptions } from "@/lib/data/lookups";
import { DAY_MS, dateInputValue, dateTimeInputValue, daysBetween, fmtDateTime, fmtRelativeDay, fmtWeekday, parseDateInput, startOfDay, startOfMonth } from "@/lib/dates";
import { db } from "@/lib/db";
import { taskFields, visitFields } from "@/lib/form-fields";
import { ACCOUNT_TYPE_LABEL, ACTIVITY_TYPE_LABEL, CLASS_LABEL, CLASS_TONE, ROLE_LABEL } from "@/lib/labels";
import { CLASS_ORDER } from "@/lib/metrics";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Visits & tasks" };

type Params = Record<string, string | undefined>;

const activityInclude = {
  owner: { select: { name: true } },
  contact: { select: { id: true, name: true, type: true, accountId: true } },
  account: { select: { id: true, name: true } },
  enquiry: { select: { id: true, name: true } },
  opportunity: { select: { id: true, name: true } },
} as const;

type WithLinks = { contact: { id: string; name: string; type: string; accountId: string | null } | null; account: { id: string; name: string } | null; enquiry: { id: string; name: string } | null; opportunity: { id: string; name: string } | null };

/** Where an activity belongs, as a link for the timeline. */
function contextOf(a: WithLinks): TimelineItem["context"] {
  if (a.enquiry) return { label: a.enquiry.name, href: `/enquiries/${a.enquiry.id}` };
  if (a.opportunity) return { label: a.opportunity.name, href: `/tieups/${a.opportunity.id}` };
  if (a.contact?.type === "DOCTOR") return { label: a.contact.name, href: `/doctors/${a.contact.id}` };
  if (a.account) return { label: a.account.name, href: `/accounts/${a.account.id}` };
  return null;
}

export default async function ActivitiesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = flatParams(await searchParams);
  const now = new Date();
  const seesTeam = can(user.role, "reports.view");
  const tab = params.tab === "visits" || params.tab === "week" || (params.tab === "team" && seesTeam) ? params.tab : "mine";
  const canVisit = can(user.role, "network.write");
  const [lookups, people, accounts] = await Promise.all([getLookups(), getPeopleOptions(), getAccountOptions()]);

  return (
    <>
      <PageHeader kicker="Business development" title="Visits & tasks" sub={fmtWeekday(now)}>
        {worksRecords(user.role) && <FormDialog title="Add a task" triggerLabel="Add task" triggerSize="md" triggerIcon="task" action={createTask} fields={taskFields(lookups.ownerOptions)} values={{ ownerId: user.id, dueAt: dateTimeInputValue(new Date(now.getTime() + DAY_MS)) }} submitLabel="Add" />}
        {canVisit && (
          <FormDialog title="Log a visit" description="To a doctor, a clinic, an insurer, a corporate. A visit dated in the future is saved as a plan." triggerLabel="Log a visit" triggerVariant="primary" triggerSize="md" triggerIcon="pin" action={logVisit} fields={visitFields({ people, accounts })} values={{ when: dateTimeInputValue(now) }} submitLabel="Save visit" />
        )}
      </PageHeader>
      <Tabs
        current={tab}
        tabs={[
          { key: "mine", label: "My day", href: "/activities" },
          { key: "week", label: "Week ahead", href: "/activities?tab=week" },
          { key: "visits", label: "Daily report", href: "/activities?tab=visits" },
          ...(seesTeam ? [{ key: "team", label: "Team", href: "/activities?tab=team" }] : []),
        ]}
      />
      {tab === "mine" && <MyDay userId={user.id} now={now} />}
      {tab === "week" && <WeekAhead userId={user.id} now={now} canVisit={canVisit} />}
      {tab === "visits" && <DailyReport params={params} user={user} now={now} owners={lookups.ownerOptions} seesTeam={seesTeam} />}
      {tab === "team" && <Team now={now} />}
    </>
  );
}

async function MyDay({ userId, now }: { userId: string; now: Date }) {
  const settings = await getSettings();
  const today = startOfDay(now);
  const tomorrow = startOfDay(now, 1);
  const [planned, visitsThisMonth, visitsToday, doneToday] = await Promise.all([
    db().activity.findMany({ where: { ownerId: userId, status: "PLANNED", dueAt: { lt: startOfDay(now, 8) } }, orderBy: { dueAt: "asc" }, include: activityInclude }),
    db().activity.count({ where: { ownerId: userId, type: "VISIT", status: "DONE", completedAt: { gte: startOfMonth(now) } } }),
    db().activity.count({ where: { ownerId: userId, type: "VISIT", status: "DONE", completedAt: { gte: today } } }),
    db().activity.findMany({ where: { ownerId: userId, status: "DONE", completedAt: { gte: today } }, orderBy: { completedAt: "desc" }, include: activityInclude }),
  ]);
  const items = planned.map((a) => ({ ...a, context: contextOf(a) }));
  const overdue = items.filter((a) => a.dueAt! < today);
  const dueToday = items.filter((a) => a.dueAt! >= today && a.dueAt! < tomorrow);
  const upcoming = items.filter((a) => a.dueAt! >= tomorrow);

  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Visits this month" value={visitsThisMonth} foot={<TargetBar actual={visitsThisMonth} target={settings.visitMonthlyTarget} />} />
        <KpiTile label="Visits today" value={visitsToday} sub="Logged so far" />
        <KpiTile label="Due today" value={dueToday.length} sub="Visits and tasks" />
        <KpiTile label="Overdue" value={overdue.length} sub="Should have been done already" tone={overdue.length ? "crit" : "good"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          {overdue.length > 0 && (
            <Card>
              <CardHeader title="Overdue" count={overdue.length} />
              <ActivityTimeline items={overdue} now={now} />
            </Card>
          )}
          <Card>
            <CardHeader title="Today" count={dueToday.length} />
            <ActivityTimeline items={dueToday} now={now} empty="Nothing planned for today." />
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Next seven days" count={upcoming.length} />
            <ActivityTimeline items={upcoming} now={now} empty="Nothing planned for the week ahead." />
          </Card>
          <Card>
            <CardHeader title="Done today" count={doneToday.length} />
            <ActivityTimeline items={doneToday.map((a) => ({ ...a, context: contextOf(a) }))} now={now} empty="Nothing logged yet today." />
          </Card>
        </div>
      </div>
    </>
  );
}

const CORE = ["A_PLUS", "A", "B"];
const STALE_DAYS = 30;
const ACCOUNT_STALE_DAYS = 45;

/**
 * The next seven days, and who is worth adding to them: doctors of the executive's own who are
 * due a visit, most valuable first, and accounts that have gone a while without contact.
 */
async function WeekAhead({ userId, now, canVisit }: { userId: string; now: Date; canVisit: boolean }) {
  const today = startOfDay(now);
  const days = Array.from({ length: 7 }, (_, i) => startOfDay(now, i));
  const [planned, doctors, stats, accounts] = await Promise.all([
    db().activity.findMany({ where: { ownerId: userId, status: "PLANNED", dueAt: { gte: today, lt: startOfDay(now, 7) } }, orderBy: { dueAt: "asc" }, include: activityInclude }),
    db().contact.findMany({ where: { type: "DOCTOR", active: true, ownerId: userId }, select: { id: true, name: true, city: true, lastVisitedAt: true, specialty: { select: { name: true } } } }),
    getDoctorStats(),
    db().account.findMany({
      where: { ownerId: userId, status: { in: ["ACTIVE", "PROSPECT"] }, activities: { none: { type: { in: ["VISIT", "MEETING", "CALL"] }, status: "DONE", completedAt: { gte: new Date(now.getTime() - ACCOUNT_STALE_DAYS * DAY_MS) } } } },
      orderBy: { name: "asc" },
      take: 30,
      select: { id: true, name: true, type: true, city: true },
    }),
  ]);
  const alreadyPlanned = new Set(planned.map((p) => p.contact?.id ?? p.account?.id));
  const suggestions = doctors
    .map((d) => ({ ...d, klass: stats.get(d.id).klass, days: d.lastVisitedAt ? daysBetween(d.lastVisitedAt, now) : null }))
    .filter((d) => !alreadyPlanned.has(d.id) && CORE.includes(d.klass) && (d.days == null || d.days > STALE_DAYS))
    .sort((a, b) => CLASS_ORDER.indexOf(a.klass) - CLASS_ORDER.indexOf(b.klass) || (b.days ?? 9999) - (a.days ?? 9999))
    .slice(0, 12);
  const quietAccounts = accounts.filter((a) => !alreadyPlanned.has(a.id)).slice(0, 8);
  const tomorrowTen = dateTimeInputValue(new Date(startOfDay(now, 1).getTime() + 10 * 3600_000));
  const planFields = visitFields(null).filter((f) => f.name === "when" || f.name === "notes").map((f) => (f.name === "notes" ? { ...f, label: "Purpose", placeholder: "What the visit is for" } : f));

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader title="The next seven days" count={planned.length} hint="Planned visits and tasks" />
        <ol className="divide-y divide-line">
          {days.map((day, index) => {
            const items = planned.filter((p) => p.dueAt! >= day && p.dueAt! < new Date(day.getTime() + DAY_MS));
            return (
              <li key={day.getTime()} className="grid gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[150px_1fr] sm:px-5">
                <div>
                  <p className="text-sm font-semibold text-ink">{index === 0 ? "Today" : index === 1 ? "Tomorrow" : fmtWeekday(day).split(",")[0]}</p>
                  <p className="text-xs text-ink-3">{fmtWeekday(day).split(", ").slice(-1)[0] ?? ""}</p>
                </div>
                {items.length === 0 ? (
                  <p className="text-[13px] text-ink-3">Nothing planned</p>
                ) : (
                  <ul className="space-y-1.5">
                    {items.map((item) => {
                      const context = contextOf(item);
                      return (
                        <li key={item.id} className="text-[13.5px]">
                          <span className="num mr-2 text-ink-3">{fmtDateTime(item.dueAt).split(", ")[1]}</span>
                          <span className="mr-1.5 rounded bg-neutral-bg px-1.5 py-0.5 text-[11px] font-semibold text-ink-2">{ACTIVITY_TYPE_LABEL[item.type]}</span>
                          {context ? (
                            <Link href={context.href} className="font-semibold text-navy hover:underline">
                              {item.subject}
                            </Link>
                          ) : (
                            <span className="font-semibold">{item.subject}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader title="Doctors due a visit" count={suggestions.length} hint={`Your A+, A and B doctors not met in ${STALE_DAYS} days, most valuable first`} />
          {suggestions.length === 0 ? (
            <EmptyState title="No one is overdue" hint="Every core doctor of yours has been met in the last month, or is already in the plan." />
          ) : (
            <ul className="divide-y divide-line">
              {suggestions.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2">
                      <Link href={`/doctors/${d.id}`} className="truncate text-sm font-semibold text-navy hover:underline">
                        {d.name}
                      </Link>
                      <Badge tone={CLASS_TONE[d.klass]}>{CLASS_LABEL[d.klass]}</Badge>
                    </p>
                    <p className="truncate text-xs text-ink-3">
                      {[d.city, d.specialty?.name].filter(Boolean).join(" · ")} · {d.lastVisitedAt ? `met ${fmtRelativeDay(d.lastVisitedAt, now)}` : "never met"}
                    </p>
                  </div>
                  {canVisit && <FormDialog title={`Plan a visit – ${d.name}`} triggerLabel="Plan" triggerVariant="soft" triggerIcon="plus" action={logVisit} fields={planFields} values={{ when: tomorrowTen }} hidden={{ contactId: d.id }} submitLabel="Add to plan" />}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {quietAccounts.length > 0 && (
          <Card>
            <CardHeader title="Accounts gone quiet" count={quietAccounts.length} hint={`Yours, with no visit, meeting or call in ${ACCOUNT_STALE_DAYS} days`} />
            <ul className="divide-y divide-line">
              {quietAccounts.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                  <div className="min-w-0">
                    <Link href={`/accounts/${a.id}`} className="block truncate text-sm font-semibold text-navy hover:underline">
                      {a.name}
                    </Link>
                    <p className="truncate text-xs text-ink-3">{[ACCOUNT_TYPE_LABEL[a.type], a.city].filter(Boolean).join(" · ")}</p>
                  </div>
                  {canVisit && <FormDialog title={`Plan a visit – ${a.name}`} triggerLabel="Plan" triggerVariant="soft" triggerIcon="plus" action={logVisit} fields={planFields} values={{ when: tomorrowTen }} hidden={{ accountId: a.id }} submitLabel="Add to plan" />}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}

/** The department's daily field report: one row per person or organisation visited. */
async function DailyReport({ params, user, now, owners, seesTeam }: { params: Params; user: { id: string; name: string }; now: Date; owners: { value: string; label: string }[]; seesTeam: boolean }) {
  const day = parseDateInput(params.date) ?? startOfDay(now);
  const ownerId = seesTeam ? (params.owner === "all" ? undefined : (params.owner ?? user.id)) : user.id;
  const [visits, stats, owner] = await Promise.all([
    db().activity.findMany({
      where: { type: "VISIT", status: "DONE", completedAt: { gte: day, lt: new Date(day.getTime() + DAY_MS) }, ownerId },
      orderBy: { completedAt: "asc" },
      include: {
        owner: { select: { name: true } },
        contact: { select: { id: true, name: true, type: true, mobile: true, city: true, designation: true, specialty: { select: { name: true } } } },
        account: { select: { id: true, name: true, type: true, city: true } },
      },
    }),
    getDoctorStats(),
    ownerId ? db().user.findUnique({ where: { id: ownerId }, select: { name: true, designation: true, role: true, territory: { select: { name: true } } } }) : null,
  ]);
  const places = [...new Set(visits.map((v) => v.placeWorked).filter(Boolean))];
  const exportQuery = new URLSearchParams({ date: dateInputValue(day), ...(ownerId ? { owner: ownerId } : {}) });

  return (
    <Card>
      <FilterBar date={{ name: "date", label: "Date", fallback: dateInputValue(day) }} filters={seesTeam ? [{ name: "owner", label: `${user.name} (me)`, options: [{ value: "all", label: "Everyone" }, ...owners] }] : []}>
        <Link href={`/api/export/visits?${exportQuery}`} className={buttonClass("outline", "sm")} prefetch={false}>
          <Download size={14} aria-hidden /> Export
        </Link>
        <span className="hidden text-xs text-ink-3 sm:inline-flex sm:items-center sm:gap-1">
          <Printer size={13} aria-hidden /> Print from the browser
        </span>
      </FilterBar>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 border-y border-line bg-shell/40 px-4 py-3 text-[13px] sm:grid-cols-4 sm:px-5">
        <div>
          <dt className="text-xs text-ink-3">Employee</dt>
          <dd className="font-semibold">{owner?.name ?? "Everyone"}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-3">Designation</dt>
          <dd>{owner ? (owner.designation ?? ROLE_LABEL[owner.role]) : "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-3">HQ</dt>
          <dd>{owner?.territory?.name ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-3">Place worked</dt>
          <dd>{places.join(", ") || "—"}</dd>
        </div>
      </dl>
      {visits.length === 0 ? (
        <EmptyState title="No visits logged for this day" hint="Log each visit as it happens; this report builds itself." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>#</Th>
              <Th>Class</Th>
              <Th>Met</Th>
              <Th>Speciality / role</Th>
              <Th>Location</Th>
              <Th>Contact no.</Th>
              <Th>Remarks</Th>
              {!ownerId && <Th>By</Th>}
            </tr>
          </thead>
          <tbody>
            {visits.map((v, index) => {
              const klass = v.contact?.type === "DOCTOR" ? stats.get(v.contact.id).klass : null;
              return (
                <Tr key={v.id}>
                  <Td className="num text-ink-3">{index + 1}</Td>
                  <Td>{klass ? <Badge tone={CLASS_TONE[klass]}>{CLASS_LABEL[klass]}</Badge> : <span className="text-xs text-ink-3">{v.account ? ACCOUNT_TYPE_LABEL[v.account.type] : "—"}</span>}</Td>
                  <Td>
                    {v.contact ? (
                      v.contact.type === "DOCTOR" ? (
                        <Link href={`/doctors/${v.contact.id}`} className="font-semibold text-navy hover:underline">
                          {v.contact.name}
                        </Link>
                      ) : (
                        <span className="font-semibold">{v.contact.name}</span>
                      )
                    ) : (
                      <span className="font-semibold">{v.account?.name}</span>
                    )}
                    {v.contact && v.account && (
                      <p className="text-xs text-ink-3">
                        <Link href={`/accounts/${v.account.id}`} className="hover:underline">
                          {v.account.name}
                        </Link>
                      </p>
                    )}
                  </Td>
                  <Td>{v.contact?.specialty?.name ?? v.contact?.designation ?? "—"}</Td>
                  <Td>{v.placeWorked ?? v.contact?.city ?? v.account?.city ?? "—"}</Td>
                  <Td className="num whitespace-nowrap">{v.contact?.mobile ?? "—"}</Td>
                  <Td>
                    <p className="max-w-[22rem] text-[13px]">{v.notes ?? "—"}</p>
                    <p className="text-xs text-ink-3">{fmtDateTime(v.completedAt)}</p>
                  </Td>
                  {!ownerId && <Td>{v.owner.name}</Td>}
                </Tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

async function Team({ now }: { now: Date }) {
  const settings = await getSettings();
  const monthStart = startOfMonth(now);
  const today = startOfDay(now);
  const [staff, monthVisits, todayVisits, overdue, doctorsMet] = await Promise.all([
    db().user.findMany({ where: { active: true, role: { in: ["BD_EXECUTIVE", "BD_MANAGER"] } }, orderBy: { name: "asc" }, include: { territory: { select: { name: true } } } }),
    db().activity.groupBy({ by: ["ownerId"], where: { type: "VISIT", status: "DONE", completedAt: { gte: monthStart } }, _count: { _all: true } }),
    db().activity.groupBy({ by: ["ownerId"], where: { type: "VISIT", status: "DONE", completedAt: { gte: today } }, _count: { _all: true } }),
    db().activity.groupBy({ by: ["ownerId"], where: { status: "PLANNED", dueAt: { lt: today } }, _count: { _all: true } }),
    db().activity.findMany({ where: { type: "VISIT", status: "DONE", completedAt: { gte: monthStart }, contactId: { not: null } }, distinct: ["ownerId", "contactId"], select: { ownerId: true } }),
  ]);
  const of = (rows: { ownerId: string; _count: { _all: number } }[], id: string) => rows.find((r) => r.ownerId === id)?._count._all ?? 0;
  const rows = staff
    .map((u) => ({ ...u, month: of(monthVisits, u.id), today: of(todayVisits, u.id), overdue: of(overdue, u.id), people: doctorsMet.filter((d) => d.ownerId === u.id).length }))
    .sort((a, b) => b.month - a.month);

  return (
    <Card>
      <CardHeader title="Field activity this month" hint={`Each executive is expected to make ${settings.visitMonthlyTarget} visits a month`} />
      <Table>
        <thead>
          <tr>
            <Th>Person</Th>
            <Th>HQ</Th>
            <Th right>Today</Th>
            <Th right>This month</Th>
            <Th className="w-56">Against target</Th>
            <Th right>People met</Th>
            <Th right>Overdue items</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((u) => (
            <Tr key={u.id}>
              <Td>
                <p className="font-semibold">{u.name}</p>
                <p className="text-xs text-ink-3">{u.designation ?? ROLE_LABEL[u.role]}</p>
              </Td>
              <Td>{u.territory?.name ?? "—"}</Td>
              <Td right>{u.today}</Td>
              <Td right>{u.month}</Td>
              <Td>{u.role === "BD_EXECUTIVE" ? <TargetBar actual={u.month} target={settings.visitMonthlyTarget} /> : <span className="text-xs text-ink-3">No individual target</span>}</Td>
              <Td right>{u.people}</Td>
              <Td right>{u.overdue ? <span className="font-semibold text-crimson">{u.overdue}</span> : "—"}</Td>
            </Tr>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}
