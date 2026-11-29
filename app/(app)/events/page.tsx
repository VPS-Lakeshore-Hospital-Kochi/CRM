import type { Metadata } from "next";
import Link from "next/link";
import { saveEvent } from "@/actions/marketing";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { FormDialog } from "@/components/ui/form-dialog";
import { KpiTile, TargetBar } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { can } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { flatParams } from "@/lib/data/enquiries";
import { getAccountOptions, getCampaignOptions, getLookups } from "@/lib/data/lookups";
import { dateTimeInputValue, fmtDateTime, fmtMonth, fmtRelativeDay, startOfDay, startOfMonth } from "@/lib/dates";
import { db } from "@/lib/db";
import { eventFields } from "@/lib/form-fields";
import type { Prisma } from "@/lib/generated/prisma/client";
import { EventType } from "@/lib/generated/prisma/enums";
import { EVENT_STATUS_LABEL, EVENT_STATUS_TONE, EVENT_TYPE_LABEL, options } from "@/lib/labels";

export const metadata: Metadata = { title: "Events" };

const PAGE_SIZE = 25;
const CAMP_TYPES: EventType[] = ["MEDICAL_CAMP", "FIRST_AID_TRAINING"];

export default async function EventsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = flatParams(await searchParams);
  const now = new Date();
  const page = Math.max(1, Number(params.page) || 1);
  const past = params.view === "past";
  const today = startOfDay(now);
  const monthStart = startOfMonth(now);
  const monthEnd = startOfMonth(now, 1);

  const where: Prisma.EventWhereInput = past ? { date: { lt: today } } : { date: { gte: today } };
  if (params.type && params.type in EventType) where.type = params.type as EventType;
  if (params.territory) where.territoryId = params.territory;
  if (params.owner === "me") where.ownerId = user.id;
  else if (params.owner) where.ownerId = params.owner;
  const q = params.q?.trim();
  if (q) where.OR = [{ name: { contains: q, mode: "insensitive" } }, { city: { contains: q, mode: "insensitive" } }];

  const inMonth = { date: { gte: monthStart, lt: monthEnd }, status: { not: "CANCELLED" as const } };
  const [lookups, accounts, campaigns, total, rows, upcomingCount, cmes, camps, targets, reach] = await Promise.all([
    getLookups(),
    getAccountOptions(),
    getCampaignOptions(),
    db().event.count({ where }),
    db().event.findMany({
      where,
      orderBy: { date: past ? "desc" : "asc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { owner: { select: { name: true } }, account: { select: { name: true } }, specialty: { select: { name: true } }, _count: { select: { enquiries: true, attendees: true } } },
    }),
    db().event.count({ where: { date: { gte: today }, status: "PLANNED" } }),
    db().event.count({ where: { ...inMonth, type: "CME" } }),
    db().event.count({ where: { ...inMonth, type: { in: CAMP_TYPES } } }),
    db().target.findMany({ where: { month: monthStart, metric: { in: ["CMES", "CAMPS"] } } }),
    db().event.aggregate({ where: { date: { gte: monthStart, lt: monthEnd }, status: "COMPLETED" }, _sum: { attendeeCount: true, screenedCount: true } }),
  ]);
  const target = (metric: string) => targets.find((t) => t.metric === metric)?.value ?? null;
  const fields = eventFields({ owners: lookups.ownerOptions, specialties: lookups.specialtyOptions, territories: lookups.territoryOptions, accounts, campaigns });

  return (
    <>
      <PageHeader kicker="Marketing" title="Events" sub="CMEs, focus-group meets, camps, health talks, trainings, roadshows and conferences.">
        {can(user.role, "events.write") && (
          <FormDialog title="New event" triggerLabel="New event" triggerVariant="primary" triggerSize="md" triggerIcon="plus" action={saveEvent} fields={fields} values={{ type: "CME", status: "PLANNED", ownerId: user.id, date: dateTimeInputValue(new Date(now.getTime() + 14 * 86_400_000)) }} submitLabel="Create event" />
        )}
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label={`CMEs in ${fmtMonth(now)}`} value={cmes} foot={<TargetBar actual={cmes} target={target("CMES")} />} />
        <KpiTile label="Camps and trainings" value={camps} foot={<TargetBar actual={camps} target={target("CAMPS")} />} />
        <KpiTile label="People reached this month" value={(reach._sum.attendeeCount ?? 0).toLocaleString("en-IN")} sub={`${(reach._sum.screenedCount ?? 0).toLocaleString("en-IN")} screened at camps`} />
        <KpiTile label="Coming up" value={upcomingCount} sub="Planned events" />
      </div>

      <Tabs current={past ? "past" : "upcoming"} tabs={[{ key: "upcoming", label: "Upcoming", href: "/events" }, { key: "past", label: "Past", href: "/events?view=past" }]} />

      <Card>
        <FilterBar
          searchPlaceholder="Event or place"
          filters={[
            { name: "type", label: "Type", options: options(EVENT_TYPE_LABEL) },
            { name: "territory", label: "Territory", options: lookups.territoryOptions },
            { name: "owner", label: "Owner", options: [{ value: "me", label: "Me" }, ...lookups.ownerOptions] },
          ]}
        />
        {total === 0 ? (
          <EmptyState title={past ? "No past events match" : "Nothing planned"} hint={past ? undefined : "Plan the next CME or camp."} />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Event</Th>
                  <Th>When</Th>
                  <Th>Where</Th>
                  <Th right>Attendance</Th>
                  <Th right>Enquiries</Th>
                  <Th>Status</Th>
                  <Th>Owner</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((ev) => (
                  <Tr key={ev.id}>
                    <Td>
                      <Link href={`/events/${ev.id}`} className="font-semibold text-navy hover:underline">
                        {ev.name}
                      </Link>
                      <p className="text-xs text-ink-3">{[EVENT_TYPE_LABEL[ev.type], ev.specialty?.name].filter(Boolean).join(" · ")}</p>
                    </Td>
                    <Td className="whitespace-nowrap">
                      <p>{fmtDateTime(ev.date)}</p>
                      <p className="text-xs text-ink-3">{fmtRelativeDay(ev.date, now)}</p>
                    </Td>
                    <Td>
                      <p>{ev.city ?? "—"}</p>
                      <p className="max-w-[14rem] truncate text-xs text-ink-3">{ev.account?.name ?? ev.venue ?? ""}</p>
                    </Td>
                    <Td right>
                      {ev.attendeeCount ?? "—"}
                      {ev.expectedAttendees != null && <span className="text-xs text-ink-3"> / {ev.expectedAttendees}</span>}
                    </Td>
                    <Td right>{ev._count.enquiries || "—"}</Td>
                    <Td>
                      <Badge tone={ev.status === "PLANNED" && ev.date < now ? "warn" : EVENT_STATUS_TONE[ev.status]}>{ev.status === "PLANNED" && ev.date < now ? "Outcome not recorded" : EVENT_STATUS_LABEL[ev.status]}</Badge>
                    </Td>
                    <Td>{ev.owner?.name ?? "—"}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} params={params} basePath="/events" />
          </>
        )}
      </Card>
    </>
  );
}
