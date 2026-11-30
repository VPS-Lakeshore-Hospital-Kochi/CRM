import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createTask, logVisit } from "@/actions/activities";
import { saveContact } from "@/actions/network";
import { addReferral, grantPortalAccess, revokePortalAccess } from "@/actions/referrals";
import { ActivityTimeline } from "@/components/activity-timeline";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, DetailList } from "@/components/ui/card";
import { TrendChart } from "@/components/ui/charts";
import { FormDialog } from "@/components/ui/form-dialog";
import { KpiTile } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { can, worksRecords } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { getDoctorStats } from "@/lib/data/doctors";
import { getAccountOptions, getLookups } from "@/lib/data/lookups";
import { bucketByMonth, sum } from "@/lib/data/series";
import { dateTimeInputValue, fmtDate, fmtDateTime, fmtRelativeDay, lastMonths } from "@/lib/dates";
import { db } from "@/lib/db";
import { doctorFields, formValues, referralFields, taskFields, visitFields } from "@/lib/form-fields";
import { inrCompact, pct } from "@/lib/format";
import { CLASS_LABEL, CLASS_TONE, STAGE_LABEL, STAGE_TONE } from "@/lib/labels";

export const metadata: Metadata = { title: "Referring doctor" };

export default async function DoctorPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const now = new Date();
  const months = lastMonths(now, 6);
  const doctor = await db().contact.findUnique({ where: { id }, include: { specialty: true, account: true, territory: true, owner: true } });
  if (!doctor || doctor.type !== "DOCTOR") notFound();

  const [lookups, stats, accounts, referrals, recent, activities, activityCount] = await Promise.all([
    getLookups(),
    getDoctorStats(),
    getAccountOptions(),
    db().enquiry.findMany({ where: { referrerId: id, createdAt: { gte: months[0] } }, select: { createdAt: true, walkedInAt: true, admittedAt: true, revenue: true } }),
    db().enquiry.findMany({ where: { referrerId: id }, orderBy: { createdAt: "desc" }, take: 12, include: { specialty: { select: { name: true } } } }),
    // Everything still planned, and the latest of what has happened.
    db().activity.findMany({ where: { contactId: id, OR: [{ status: "PLANNED" }, { createdAt: { gte: new Date(now.getTime() - 60 * 86_400_000) } }] }, orderBy: { createdAt: "desc" }, take: 15, include: { owner: { select: { name: true } } } }),
    db().activity.count({ where: { contactId: id } }),
  ]);
  const mine = stats.get(id);
  const canEdit = can(user.role, "network.write");
  const series = bucketByMonth(referrals, months, (r) => r.createdAt).map((b) => ({
    label: b.label,
    referred: b.rows.length,
    arrived: b.rows.filter((r) => r.walkedInAt).length,
  }));
  const arrived = referrals.filter((r) => r.walkedInAt).length;
  const feedbackDue = recent.filter((r) => r.walkedInAt && !r.feedbackSentAt).length;
  const editFields = doctorFields({ owners: lookups.ownerOptions, specialties: lookups.specialtyOptions, territories: lookups.territoryOptions, accounts });

  return (
    <>
      <PageHeader
        back={{ href: "/doctors", label: "Referral doctors" }}
        title={doctor.name}
        sub={
          <>
            <Badge tone={CLASS_TONE[mine.klass]}>{mine.klass === "UNCLASSIFIED" ? "Unclassified" : `Class ${CLASS_LABEL[mine.klass]}`}</Badge>
            <span>{[doctor.specialty?.name, doctor.qualification].filter(Boolean).join(" · ")}</span>
            {doctor.account && (
              <Link href={`/accounts/${doctor.account.id}`} className="text-blue-ink hover:underline">
                {doctor.account.name}
              </Link>
            )}
          </>
        }
      >
        {canEdit && (
          <>
            <FormDialog title={`Visit – ${doctor.name}`} description="A visit dated in the future is saved as a plan." triggerLabel="Log a visit" triggerVariant="primary" triggerSize="md" triggerIcon="pin" action={logVisit} fields={visitFields(null)} values={{ when: dateTimeInputValue(now), placeWorked: doctor.city }} hidden={{ contactId: doctor.id }} submitLabel="Save visit" />
            <FormDialog title={`Referral from ${doctor.name}`} description="It goes straight into the enquiry pipeline, tied to this doctor." triggerLabel="Add referral" triggerSize="md" triggerIcon="plus" action={addReferral} fields={referralFields({ specialties: lookups.specialtyOptions })} values={{ city: doctor.city }} hidden={{ referrerId: doctor.id }} submitLabel="Add referral" />
            <FormDialog title="Add a task" triggerLabel="Task" triggerSize="md" triggerIcon="task" action={createTask} fields={taskFields(lookups.ownerOptions)} values={{ ownerId: user.id, dueAt: dateTimeInputValue(new Date(now.getTime() + 86_400_000)) }} hidden={{ contactId: doctor.id, ...(doctor.accountId ? { accountId: doctor.accountId } : {}) }} submitLabel="Add" />
            <FormDialog title="Edit doctor" triggerLabel="Edit" triggerSize="md" triggerIcon="pencil" action={saveContact} fields={editFields} values={formValues(editFields, doctor)} hidden={{ id: doctor.id, type: "DOCTOR" }} />
          </>
        )}
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Referred this month" value={mine.thisMonth} sub={`${mine.avgPerMonth.toFixed(1)} a month on average`} />
        <KpiTile label="Arrived, last 6 months" value={pct(arrived, referrals.length)} sub={`${arrived} of ${referrals.length} referred`} />
        <KpiTile label="Billed, last 6 months" value={inrCompact(sum(referrals, (r) => r.revenue))} sub={`${referrals.filter((r) => r.admittedAt).length} admissions`} />
        <KpiTile label="Last met" value={doctor.lastVisitedAt ? fmtRelativeDay(doctor.lastVisitedAt, now) : "Never"} sub={doctor.lastVisitedAt ? fmtDate(doctor.lastVisitedAt) : "No visit logged"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Referrals by month" hint="Patients referred, and how many of them arrived" />
            <CardBody>
              <TrendChart kind="bar" data={series} series={[{ key: "referred", label: "Referred", color: "muted" }, { key: "arrived", label: "Arrived", color: 1 }]} height={220} />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Recent referrals" count={recent.length}>
              {feedbackDue > 0 && <Badge tone="warn">{feedbackDue} awaiting feedback</Badge>}
              <Link href={`/referrals?referrer=${doctor.id}`} className="text-[13px] font-semibold text-blue-ink hover:underline">
                See all
              </Link>
            </CardHeader>
            {recent.length === 0 ? (
              <EmptyState title="No referrals yet" hint="Add one here, or give the doctor portal access to refer directly." />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Patient</Th>
                    <Th>For</Th>
                    <Th>Stage</Th>
                    <Th>Feedback</Th>
                    <Th>Referred</Th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((r) => (
                    <Tr key={r.id}>
                      <Td>
                        <Link href={`/enquiries/${r.id}`} className="font-semibold text-navy hover:underline">
                          {r.name}
                        </Link>
                        {r.urgent && <Badge tone="crit" className="ml-1.5">Urgent</Badge>}
                        <p className="num text-xs text-ink-3">{r.ref}</p>
                      </Td>
                      <Td>
                        <p className="max-w-[14rem] truncate">{r.interest ?? "—"}</p>
                        <p className="text-xs text-ink-3">{r.specialty?.name}</p>
                      </Td>
                      <Td>
                        <Badge tone={STAGE_TONE[r.stage]}>{STAGE_LABEL[r.stage]}</Badge>
                      </Td>
                      <Td>{r.feedbackSentAt ? <span className="text-ink-2">Sent {fmtRelativeDay(r.feedbackSentAt, now)}</span> : r.walkedInAt ? <Badge tone="warn">Due</Badge> : <span className="text-ink-3">—</span>}</Td>
                      <Td className="whitespace-nowrap">{fmtRelativeDay(r.createdAt, now)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          <Card>
            <CardHeader title="Visits and tasks" count={activityCount} hint={activityCount > activities.length ? "Planned items and the most recent visits" : undefined} />
            <ActivityTimeline readOnly={!worksRecords(user.role)} items={activities} now={now} empty="No visits logged yet." />
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Details" />
            <CardBody>
              <DetailList
                items={[
                  { label: "Mobile", value: doctor.mobile ? <a className="num text-blue-ink hover:underline" href={`tel:${doctor.mobile}`}>{doctor.mobile}</a> : "—" },
                  { label: "Email", value: doctor.email },
                  { label: "Town", value: doctor.city },
                  { label: "Territory", value: doctor.territory?.name },
                  { label: "Relationship owner", value: doctor.owner?.name },
                  { label: "Registration no.", value: doctor.registrationNo },
                ]}
              />
              {doctor.notes && <p className="mt-4 whitespace-pre-line rounded-xl bg-shell/70 p-3 text-[13px] text-ink-2">{doctor.notes}</p>}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Referrer portal" hint="Lets the doctor refer patients and follow them online" />
            <CardBody className="space-y-3">
              {doctor.portalEnabled ? (
                <>
                  <p className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
                    <Badge tone="good">Access on</Badge>
                    {doctor.portalLastLoginAt ? `Last signed in ${fmtDateTime(doctor.portalLastLoginAt)}` : "Has not signed in yet"}
                  </p>
                  <p className="text-[13px] text-ink-2">
                    The doctor signs in at <span className="font-semibold text-ink">/portal</span> with their mobile number and access code.
                  </p>
                </>
              ) : (
                <p className="text-[13px] text-ink-2">Off. Give access to issue a code; pass it to the doctor along with the portal address.</p>
              )}
              {canEdit && (
                <div className="flex flex-wrap gap-2">
                  <FormDialog
                    title={doctor.portalEnabled ? "Issue a new access code" : "Give portal access"}
                    description={doctor.portalEnabled ? "The current code stops working and the doctor is signed out." : `${doctor.name} will sign in with the mobile number on this record and the code shown next.`}
                    triggerLabel={doctor.portalEnabled ? "New access code" : "Give access"}
                    triggerVariant={doctor.portalEnabled ? "outline" : "soft"}
                    triggerIcon="key"
                    action={grantPortalAccess}
                    fields={[]}
                    hidden={{ id: doctor.id }}
                    submitLabel="Generate code"
                  />
                  {doctor.portalEnabled && (
                    <ActionButton action={revokePortalAccess.bind(null, doctor.id)} variant="ghost" confirm="Switch off access?">
                      Switch off
                    </ActionButton>
                  )}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
