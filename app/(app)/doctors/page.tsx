import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { logVisit } from "@/actions/activities";
import { saveContact } from "@/actions/network";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { FormDialog } from "@/components/ui/form-dialog";
import { KpiTile } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { can } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { getDoctorStats } from "@/lib/data/doctors";
import { flatParams } from "@/lib/data/enquiries";
import { getAccountOptions, getLookups, getPeopleOptions } from "@/lib/data/lookups";
import { DAY_MS, dateTimeInputValue, daysBetween, fmtRelativeDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { doctorFields, visitFields } from "@/lib/form-fields";
import type { Prisma } from "@/lib/generated/prisma/client";
import { CLASS_LABEL, CLASS_TONE } from "@/lib/labels";
import { CLASS_ORDER } from "@/lib/metrics";

export const metadata: Metadata = { title: "Referral doctors" };

const PAGE_SIZE = 30;
/** A doctor in one of these classes who has not been met for this long needs a visit. */
const STALE_DAYS = 30;
const CORE_CLASSES = ["A_PLUS", "A", "B"];

export default async function DoctorsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = flatParams(await searchParams);
  const page = Math.max(1, Number(params.page) || 1);
  const now = new Date();
  const canEdit = can(user.role, "network.write");

  const where: Prisma.ContactWhereInput = { type: "DOCTOR", active: true };
  if (params.territory) where.territoryId = params.territory;
  if (params.specialty) where.specialtyId = params.specialty;
  if (params.owner === "me") where.ownerId = user.id;
  else if (params.owner) where.ownerId = params.owner;
  if (params.visit === "stale") where.OR = [{ lastVisitedAt: null }, { lastVisitedAt: { lt: new Date(now.getTime() - STALE_DAYS * DAY_MS) } }];
  if (params.portal === "yes") where.portalEnabled = true;
  const q = params.q?.trim();
  if (q) where.AND = [{ OR: [{ name: { contains: q, mode: "insensitive" } }, { city: { contains: q, mode: "insensitive" } }, { account: { name: { contains: q, mode: "insensitive" } } }] }];

  const [lookups, stats, accounts, people, all, everyDoctor] = await Promise.all([
    getLookups(),
    getDoctorStats(),
    getAccountOptions(),
    getPeopleOptions(),
    db().contact.findMany({ where, include: { specialty: { select: { name: true } }, account: { select: { id: true, name: true } }, territory: { select: { name: true } }, owner: { select: { name: true } } } }),
    db().contact.findMany({ where: { type: "DOCTOR", active: true }, select: { id: true, lastVisitedAt: true } }),
  ]);

  // Class is derived, so the class filter and the ranking happen here rather than in the query.
  const rows = all
    .map((d) => ({ ...d, stats: stats.get(d.id) }))
    .filter((d) => !params.class || d.stats.klass === params.class)
    .sort((a, b) => b.stats.avgPerMonth - a.stats.avgPerMonth || b.stats.thisMonth - a.stats.thisMonth || a.name.localeCompare(b.name));
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const classCounts = Object.fromEntries(CLASS_ORDER.map((k) => [k, 0])) as Record<string, number>;
  let staleCore = 0;
  for (const d of everyDoctor) {
    const klass = stats.get(d.id).klass;
    classCounts[klass]++;
    if (CORE_CLASSES.includes(klass) && (!d.lastVisitedAt || daysBetween(d.lastVisitedAt, now) > STALE_DAYS)) staleCore++;
  }
  const fields = doctorFields({ owners: lookups.ownerOptions, specialties: lookups.specialtyOptions, territories: lookups.territoryOptions, accounts });

  return (
    <>
      <PageHeader kicker="Business development" title="Referral doctors" sub={`Classed by average referrals a month over the last ${stats.window} completed months.`}>
        <Link href="/api/export/doctors" className={buttonClass("outline", "md")} prefetch={false}>
          <Download size={16} aria-hidden /> Export
        </Link>
        {canEdit && (
          <>
            <FormDialog title="Add a referring doctor" triggerLabel="Add doctor" triggerSize="md" triggerIcon="plus" action={saveContact} fields={fields} values={{ ownerId: user.id, territoryId: user.territoryId }} hidden={{ type: "DOCTOR" }} submitLabel="Add doctor" />
            <FormDialog title="Log a visit" description="A visit dated in the future is saved as a plan." triggerLabel="Log a visit" triggerVariant="primary" triggerSize="md" triggerIcon="pin" action={logVisit} fields={visitFields({ people, accounts })} values={{ when: dateTimeInputValue(now) }} submitLabel="Save visit" />
          </>
        )}
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {(["A_PLUS", "A", "B", "C"] as const).map((k) => (
          <KpiTile key={k} label={`Class ${CLASS_LABEL[k]}`} value={classCounts[k]} sub={k === "A_PLUS" ? "Most active referrers" : k === "C" ? "Occasional referrers" : "doctors"} href={`/doctors?class=${k}`} />
        ))}
        <KpiTile label={`A+, A, B not met in ${STALE_DAYS} days`} value={staleCore} sub="Core doctors due a visit" tone={staleCore ? "accent" : "good"} href="/doctors?visit=stale" />
      </div>

      <Card>
        <FilterBar
          searchPlaceholder="Doctor, clinic or town"
          filters={[
            { name: "class", label: "Class", options: CLASS_ORDER.map((k) => ({ value: k, label: k === "UNCLASSIFIED" ? "Unclassified" : `Class ${CLASS_LABEL[k]}` })) },
            { name: "territory", label: "Territory", options: lookups.territoryOptions },
            { name: "specialty", label: "Speciality", options: lookups.specialtyOptions },
            { name: "owner", label: "Owner", options: [{ value: "me", label: "Me" }, ...lookups.ownerOptions] },
            { name: "visit", label: "Last visit", options: [{ value: "stale", label: `Not met in ${STALE_DAYS} days` }] },
            { name: "portal", label: "Portal", options: [{ value: "yes", label: "Has portal access" }] },
          ]}
        />
        {rows.length === 0 ? (
          <EmptyState title="No doctors match" hint="Clear a filter, or add the doctor." />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Doctor</Th>
                  <Th>Practises at</Th>
                  <Th>Class</Th>
                  <Th right>This month</Th>
                  <Th right>Avg / month</Th>
                  <Th>Last met</Th>
                  <Th>Owner</Th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((d) => {
                  const days = d.lastVisitedAt ? daysBetween(d.lastVisitedAt, now) : null;
                  const stale = CORE_CLASSES.includes(d.stats.klass) && (days == null || days > STALE_DAYS);
                  return (
                    <Tr key={d.id}>
                      <Td>
                        <Link href={`/doctors/${d.id}`} className="font-semibold text-navy hover:underline">
                          {d.name}
                        </Link>
                        <p className="text-xs text-ink-3">{[d.specialty?.name, d.qualification].filter(Boolean).join(" · ") || "—"}</p>
                      </Td>
                      <Td>
                        {d.account ? (
                          <Link href={`/accounts/${d.account.id}`} className="hover:text-blue-ink hover:underline">
                            {d.account.name}
                          </Link>
                        ) : (
                          <span>{d.city ?? "—"}</span>
                        )}
                        <p className="text-xs text-ink-3">{d.territory?.name ?? "No territory"}</p>
                      </Td>
                      <Td>
                        <Badge tone={CLASS_TONE[d.stats.klass]}>{CLASS_LABEL[d.stats.klass]}</Badge>
                      </Td>
                      <Td right>{d.stats.thisMonth}</Td>
                      <Td right>{d.stats.avgPerMonth.toFixed(1)}</Td>
                      <Td className="whitespace-nowrap">
                        <span className={stale ? "font-semibold text-crimson" : undefined}>{d.lastVisitedAt ? fmtRelativeDay(d.lastVisitedAt, now) : "never"}</span>
                      </Td>
                      <Td>{d.owner?.name ?? "—"}</Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} params={params} basePath="/doctors" />
          </>
        )}
      </Card>
    </>
  );
}
