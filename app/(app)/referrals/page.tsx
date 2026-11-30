import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { addReferral, sendFeedback } from "@/actions/referrals";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { FormDialog } from "@/components/ui/form-dialog";
import { KpiTile } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { can } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { IS_REFERRAL, PARTNER_GROUPS, PERIOD_OPTIONS, enquiryWhere, flatParams } from "@/lib/data/enquiries";
import { getAccountOptions, getDoctorOptions, getLookups } from "@/lib/data/lookups";
import { fmtRelativeDay, startOfMonth } from "@/lib/dates";
import { db } from "@/lib/db";
import { FEEDBACK_FIELDS, referralFields } from "@/lib/form-fields";
import { pct } from "@/lib/format";
import { ACCOUNT_TYPE_LABEL, STAGE_LABEL, STAGE_TONE, options } from "@/lib/labels";

export const metadata: Metadata = { title: "Referrals" };

const PAGE_SIZE = 25;
const VIEWS = [
  { key: "all", label: "All referrals" },
  { key: "feedback-due", label: "Feedback due" },
  { key: "urgent", label: "Urgent, open" },
  { key: "portal", label: "From the portal" },
];

export default async function ReferralsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = flatParams(await searchParams);
  const now = new Date();
  const page = Math.max(1, Number(params.page) || 1);
  const view = VIEWS.some((v) => v.key === params.view) ? params.view! : "all";
  const where = enquiryWhere({ ...params, referral: view }, user.id, now);
  const canEdit = can(user.role, "enquiries.write");
  const canAdd = canEdit || can(user.role, "network.write");
  const monthStart = startOfMonth(now);

  const [lookups, doctors, accounts, total, rows, month, feedbackDue, urgentOpen, fromPortal] = await Promise.all([
    getLookups(),
    getDoctorOptions(),
    getAccountOptions(),
    db().enquiry.count({ where }),
    db().enquiry.findMany({
      where,
      orderBy: view === "feedback-due" ? { walkedInAt: "asc" } : { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { referrer: { select: { id: true, name: true, type: true } }, account: { select: { id: true, name: true, type: true } }, specialty: { select: { name: true } }, owner: { select: { name: true } } },
    }),
    db().enquiry.aggregate({ where: { AND: [IS_REFERRAL, { createdAt: { gte: monthStart } }] }, _count: { _all: true, walkedInAt: true, admittedAt: true } }),
    db().enquiry.count({ where: { AND: [IS_REFERRAL, { walkedInAt: { not: null }, feedbackSentAt: null }] } }),
    db().enquiry.count({ where: { AND: [IS_REFERRAL, { urgent: true, stage: { in: ["NEW", "CONNECTED", "APPOINTMENT"] } }] } }),
    db().enquiry.count({ where: { channel: "PORTAL" } }),
  ]);

  const href = (key: string) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v && k !== "page" && k !== "view") q.set(k, v);
    if (key !== "all") q.set("view", key);
    const s = q.toString();
    return s ? `/referrals?${s}` : "/referrals";
  };
  const exportQuery = new URLSearchParams({ referral: view, ...Object.fromEntries(Object.entries(params).filter(([k, v]) => v && k !== "page" && k !== "view")) } as Record<string, string>);

  return (
    <>
      <PageHeader kicker="Business development" title="Referrals" sub="Every patient who came through a doctor, a clinic, an insurer, a corporate or a facilitator — and whether the referrer has heard back.">
        <Link href={`/api/export/enquiries?${exportQuery}`} className={buttonClass("outline", "md")} prefetch={false}>
          <Download size={16} aria-hidden /> Export
        </Link>
        {canAdd && (
          <FormDialog
            title="Add a referral"
            description="Pick the doctor, or the organisation it came through."
            triggerLabel="Add referral"
            triggerVariant="primary"
            triggerSize="md"
            triggerIcon="plus"
            action={addReferral}
            fields={referralFields({ specialties: lookups.specialtyOptions, doctors, accounts })}
            submitLabel="Add referral"
          />
        )}
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Referred this month" value={month._count._all} sub={`${pct(month._count.walkedInAt, month._count._all)} have arrived`} />
        <KpiTile label="Admitted this month" value={month._count.admittedAt} sub="From this month's referrals" />
        <KpiTile label="Feedback due" value={feedbackDue} sub="Patient seen, referrer not yet told" tone={feedbackDue ? "accent" : "good"} href="/referrals?view=feedback-due" />
        <KpiTile label="Urgent, still open" value={urgentOpen} sub="Flagged urgent by the referrer" tone={urgentOpen ? "crit" : "good"} href="/referrals?view=urgent" />
      </div>

      <Tabs
        current={view}
        tabs={VIEWS.map((v) => ({ ...v, href: href(v.key), count: v.key === "feedback-due" ? feedbackDue : v.key === "urgent" ? urgentOpen : v.key === "portal" ? fromPortal : undefined }))}
      />

      <Card>
        <FilterBar
          searchPlaceholder="Patient, mobile or reference"
          filters={[
            { name: "partner", label: "Came through", options: Object.entries(PARTNER_GROUPS).map(([value, g]) => ({ value, label: g.label })) },
            { name: "stage", label: "Stage", options: [{ value: "OPEN", label: "All open" }, ...options(STAGE_LABEL)] },
            { name: "period", label: "Referred", options: PERIOD_OPTIONS },
            { name: "specialty", label: "Speciality", options: lookups.specialtyOptions },
            { name: "owner", label: "Owner", options: [{ value: "me", label: "Me" }, ...lookups.ownerOptions] },
          ]}
        />
        {total === 0 ? (
          <EmptyState title={view === "feedback-due" ? "No feedback outstanding" : "No referrals match"} hint={view === "feedback-due" ? "Every referrer whose patient has been seen has heard back." : "Clear a filter, or add a referral."} />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Patient</Th>
                  <Th>Came through</Th>
                  <Th>For</Th>
                  <Th>Stage</Th>
                  <Th>Feedback to referrer</Th>
                  <Th>Referred</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <Tr key={r.id}>
                    <Td>
                      <Link href={`/enquiries/${r.id}`} className="font-semibold text-navy hover:underline">
                        {r.name}
                      </Link>
                      {r.urgent && <Badge tone="crit" className="ml-1.5">Urgent</Badge>}
                      <p className="num text-xs text-ink-3">
                        {r.ref}
                        {r.channel === "PORTAL" && " · via portal"}
                      </p>
                    </Td>
                    <Td>
                      {r.referrer ? (
                        <Link href={r.referrer.type === "DOCTOR" ? `/doctors/${r.referrer.id}` : `/accounts/${r.account?.id ?? ""}`} className="hover:text-blue-ink hover:underline">
                          {r.referrer.name}
                        </Link>
                      ) : (
                        <Link href={`/accounts/${r.account!.id}`} className="hover:text-blue-ink hover:underline">
                          {r.account!.name}
                        </Link>
                      )}
                      <p className="max-w-[15rem] truncate text-xs text-ink-3">{r.referrer && r.account ? r.account.name : r.account ? ACCOUNT_TYPE_LABEL[r.account.type] : "Independent practice"}</p>
                    </Td>
                    <Td>
                      <p className="max-w-[14rem] truncate">{r.interest ?? "—"}</p>
                      <p className="text-xs text-ink-3">{r.specialty?.name}</p>
                    </Td>
                    <Td>
                      <Badge tone={STAGE_TONE[r.stage]}>{STAGE_LABEL[r.stage]}</Badge>
                    </Td>
                    <Td>
                      {r.feedbackSentAt ? (
                        <span className="text-ink-2">Sent {fmtRelativeDay(r.feedbackSentAt, now)}</span>
                      ) : r.walkedInAt ? (
                        <span className="flex flex-wrap items-center gap-2">
                          <Badge tone="warn">Due · seen {fmtRelativeDay(r.walkedInAt, now)}</Badge>
                          {canEdit && <FormDialog title={`Feedback about ${r.name}`} description="Record what the referrer was told." triggerLabel="Send" triggerVariant="soft" action={sendFeedback} fields={FEEDBACK_FIELDS} hidden={{ id: r.id }} submitLabel="Save feedback" />}
                        </span>
                      ) : (
                        <span className="text-ink-3">Not yet seen</span>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap">
                      <p>{fmtRelativeDay(r.createdAt, now)}</p>
                      <p className="text-xs text-ink-3">{r.owner?.name ?? "Unassigned"}</p>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} params={params} basePath="/referrals" />
          </>
        )}
      </Card>
    </>
  );
}
