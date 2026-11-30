import type { Metadata } from "next";
import Link from "next/link";
import { Download, ShieldCheck } from "lucide-react";
import { deleteSegment, saveSegment } from "@/actions/outreach";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { FormDialog } from "@/components/ui/form-dialog";
import { KpiTile } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { can } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { flatParams } from "@/lib/data/enquiries";
import { getLookups } from "@/lib/data/lookups";
import { CHANNEL_OPTIONS, OUTCOME_OPTIONS, WITHIN_OPTIONS, describeFilters, outreachWhere, pickFilters, type OutreachFilters } from "@/lib/data/outreach";
import { fmtDate } from "@/lib/dates";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Outreach lists" };

const PAGE_SIZE = 25;

export default async function OutreachPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = flatParams(await searchParams);
  const now = new Date();
  const page = Math.max(1, Number(params.page) || 1);
  // The search box is the place filter here.
  const filters = pickFilters({ ...params, place: params.q });
  const { matching, contactable } = outreachWhere(filters, now);
  const canManage = can(user.role, "campaigns.write");

  const [lookups, total, reachable, noConsent, blocked, rows, segments] = await Promise.all([
    getLookups(),
    db().patient.count({ where: matching }),
    db().patient.count({ where: contactable }),
    db().patient.count({ where: { AND: [matching, { consentMarketing: false, doNotContact: false }] } }),
    db().patient.count({ where: { AND: [matching, { doNotContact: true }] } }),
    db().patient.findMany({ where: contactable, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, include: { enquiries: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true, specialty: { select: { name: true } } } } } }),
    db().segment.findMany({ orderBy: { createdAt: "desc" }, include: { owner: { select: { name: true } } } }),
  ]);
  const specialtyName = (id?: string) => lookups.specialtyOptions.find((s) => s.value === id)?.label;
  const query = new URLSearchParams(filters as Record<string, string>).toString();
  const hrefFor = (f: OutreachFilters) => {
    const { place, ...rest } = f;
    const p = new URLSearchParams({ ...(rest as Record<string, string>), ...(place ? { q: place } : {}) }).toString();
    return p ? `/outreach?${p}` : "/outreach";
  };

  return (
    <>
      <PageHeader kicker="Marketing" title="Outreach lists" sub="Decide who to reach for a campaign. Only people who have agreed to hear from the hospital are ever on a list.">
        {canManage && (
          <>
            <FormDialog
              title="Save this list"
              description="The filters are saved, not the people: the list is worked out again each time, so anyone who withdraws consent drops out."
              triggerLabel="Save this list"
              triggerSize="md"
              triggerIcon="plus"
              action={saveSegment}
              fields={[
                { name: "name", label: "Name", required: true, wide: true, placeholder: "Cardiac check reminder – Dec" },
                { name: "purpose", label: "What it is for", type: "textarea", placeholder: "The campaign or message this list is for" },
              ]}
              hidden={{ filters: JSON.stringify(filters) }}
              submitLabel="Save list"
            />
            {reachable > 0 ? (
              <a href={`/api/export/outreach${query ? `?${query}` : ""}`} className={buttonClass("primary", "md")}>
                <Download size={16} aria-hidden /> Export {reachable.toLocaleString("en-IN")}
              </a>
            ) : (
              <span className={buttonClass("primary", "md", "pointer-events-none opacity-50")}>
                <Download size={16} aria-hidden /> Export
              </span>
            )}
          </>
        )}
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Match the filters" value={total.toLocaleString("en-IN")} sub="Patients on record" />
        <KpiTile label="Can be contacted" value={reachable.toLocaleString("en-IN")} sub="Agreed to marketing, not opted out" tone="good" />
        <KpiTile label="Left out: no consent" value={noConsent.toLocaleString("en-IN")} sub="Have not agreed to marketing" />
        <KpiTile label="Left out: do not contact" value={blocked.toLocaleString("en-IN")} sub="Asked not to be approached" tone={blocked ? "accent" : "default"} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="min-w-0">
          <FilterBar
            searchPlaceholder="Town or city"
            filters={[
              { name: "outcome", label: "Anyone who enquired", options: OUTCOME_OPTIONS },
              { name: "specialty", label: "Any speciality", options: lookups.specialtyOptions },
              { name: "within", label: "At any time", options: WITHIN_OPTIONS },
              { name: "channel", label: "Any channel", options: CHANNEL_OPTIONS },
              { name: "abroad", label: "Anywhere", options: [{ value: "no", label: "In India" }, { value: "yes", label: "Outside India" }] },
            ]}
          />
          <p className="flex items-start gap-2 border-y border-line bg-good-bg/50 px-4 py-2.5 text-[13px] text-ink-2 sm:px-5">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-good" aria-hidden />
            <span>
              <span className="font-semibold text-ink">{describeFilters(filters, specialtyName(filters.specialty))}.</span> Showing only those who have agreed to marketing and have not asked to be left alone. Every export is recorded in the audit log.
            </span>
          </p>
          {reachable === 0 ? (
            <EmptyState title="No one on this list can be contacted" hint={total ? "People match the filters, but none of them has agreed to marketing." : "No patients match these filters."} />
          ) : (
            <>
              <Table>
                <thead>
                  <tr>
                    <Th>Patient</Th>
                    <Th>Place</Th>
                    <Th>Prefers</Th>
                    <Th>Last enquiry</Th>
                    <Th>Agreed on</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <Tr key={p.id}>
                      <Td>
                        <Link href={`/patients/${p.id}`} className="font-semibold text-navy hover:underline">
                          {p.name}
                        </Link>
                        <p className="num text-xs text-ink-3">{p.mobile ?? p.email ?? "no contact"}</p>
                      </Td>
                      <Td>{[p.city, p.country !== "India" ? p.country : null].filter(Boolean).join(", ") || "—"}</Td>
                      <Td>{p.preferredChannel ?? "—"}</Td>
                      <Td>
                        <p>{p.enquiries[0]?.specialty?.name ?? "—"}</p>
                        <p className="text-xs text-ink-3">{p.enquiries[0] ? fmtDate(p.enquiries[0].createdAt) : ""}</p>
                      </Td>
                      <Td>{p.consentAt ? fmtDate(p.consentAt) : <Badge tone="outline">Date not recorded</Badge>}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={page} pageSize={PAGE_SIZE} total={reachable} params={params} basePath="/outreach" />
            </>
          )}
        </Card>

        <Card className="self-start">
          <CardHeader title="Saved lists" count={segments.length} />
          {segments.length === 0 ? (
            <EmptyState title="None saved yet" hint="Set the filters, then save the list to come back to it." />
          ) : (
            <ul className="divide-y divide-line">
              {segments.map((s) => {
                const saved = pickFilters((s.filters ?? {}) as Record<string, unknown>);
                return (
                  <li key={s.id} className="px-4 py-3 sm:px-5">
                    <Link href={hrefFor(saved)} className="text-sm font-semibold text-navy hover:underline">
                      {s.name}
                    </Link>
                    <p className="text-xs text-ink-2">{describeFilters(saved, specialtyName(saved.specialty))}</p>
                    {s.purpose && <p className="mt-1 text-xs text-ink-3">{s.purpose}</p>}
                    <p className="mt-1 text-xs text-ink-3">
                      {s.owner?.name ?? "—"} · saved {fmtDate(s.createdAt)}
                    </p>
                    {canManage && (
                      <div className="mt-1.5">
                        <ActionButton action={deleteSegment.bind(null, s.id)} variant="ghost" confirm="Delete this list?">
                          Delete
                        </ActionButton>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
