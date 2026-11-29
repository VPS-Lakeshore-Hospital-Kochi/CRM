import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createTask, logInteraction, logVisit } from "@/actions/activities";
import { saveAccount, saveContact } from "@/actions/network";
import { addReferral } from "@/actions/referrals";
import { saveAgreement, saveOpportunity } from "@/actions/tieups";
import { ActivityTimeline } from "@/components/activity-timeline";
import { AgreementsTable } from "@/components/agreements-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, DetailList } from "@/components/ui/card";
import { FormDialog } from "@/components/ui/form-dialog";
import { KpiTile } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { can, worksRecords } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { getDoctorStats } from "@/lib/data/doctors";
import { getLookups } from "@/lib/data/lookups";
import { DAY_MS, dateInputValue, dateTimeInputValue, fmtDate, fmtRelativeDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { accountFields, agreementFields, formValues, interactionFields, keyPersonFields, opportunityFields, referralFields, taskFields, visitFields } from "@/lib/form-fields";
import { inrCompact, pct } from "@/lib/format";
import { ACCOUNT_STATUS_LABEL, ACCOUNT_STATUS_TONE, ACCOUNT_TYPE_LABEL, CLASS_LABEL, CLASS_TONE, CONTACT_TYPE_LABEL, OPP_STAGE_LABEL, OPP_STAGE_TONE, OPP_TYPE_LABEL, STAGE_LABEL, STAGE_TONE, VERTICAL_LABEL } from "@/lib/labels";
import { agreementState } from "@/lib/metrics";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const now = new Date();
  const since = new Date(now.getTime() - 365 * DAY_MS);
  const account = await db().account.findUnique({
    where: { id },
    include: {
      owner: true,
      territory: true,
      contacts: { where: { active: true }, orderBy: { name: "asc" }, include: { specialty: { select: { name: true } } } },
      opportunities: { orderBy: { createdAt: "desc" }, include: { owner: { select: { name: true } } } },
      agreements: { orderBy: { endDate: "desc" }, include: { owner: { select: { name: true } } } },
      activities: { orderBy: { createdAt: "desc" }, take: 40, include: { owner: { select: { name: true } } } },
    },
  });
  if (!account) notFound();

  const [lookups, settings, stats, funnel, recent] = await Promise.all([
    getLookups(),
    getSettings(),
    getDoctorStats(),
    db().enquiry.aggregate({ where: { accountId: id, createdAt: { gte: since } }, _count: { _all: true, walkedInAt: true, admittedAt: true }, _sum: { revenue: true } }),
    db().enquiry.findMany({ where: { accountId: id }, orderBy: { createdAt: "desc" }, take: 8, include: { referrer: { select: { name: true } } } }),
  ]);
  const canNetwork = can(user.role, "network.write");
  const canTieups = can(user.role, "tieups.write");
  const canAgreements = can(user.role, "agreements.write");
  const editFields = accountFields({ owners: lookups.ownerOptions, territories: lookups.territoryOptions });
  const personFields = keyPersonFields(lookups.ownerOptions);
  const links = { accountId: account.id };
  const agreements = account.agreements.map((a) => ({ ...a, state: agreementState(a, now, settings.agreementAlertDays) }));
  const clinical = ["HOSPITAL", "CLINIC", "NURSING_HOME", "DIAGNOSTIC_CENTRE"].includes(account.type);

  return (
    <>
      <PageHeader
        back={{ href: "/accounts", label: "Accounts" }}
        title={account.name}
        sub={
          <>
            <Badge tone={ACCOUNT_STATUS_TONE[account.status]}>{ACCOUNT_STATUS_LABEL[account.status]}</Badge>
            <span>
              {ACCOUNT_TYPE_LABEL[account.type]} · {VERTICAL_LABEL[account.vertical]}
            </span>
            <span>{[account.city, account.country !== "India" ? account.country : null].filter(Boolean).join(", ")}</span>
          </>
        }
      >
        {canNetwork && (
          <>
            <FormDialog title={`Visit – ${account.name}`} description="A visit dated in the future is saved as a plan." triggerLabel="Log a visit" triggerVariant="primary" triggerSize="md" triggerIcon="pin" action={logVisit} fields={[{ name: "contactId", label: "Person met", type: "select", options: account.contacts.map((c) => ({ value: c.id, label: c.designation ? `${c.name} · ${c.designation}` : c.name })) }, ...visitFields(null)]} values={{ when: dateTimeInputValue(now), placeWorked: account.city }} hidden={links} submitLabel="Save visit" />
            <FormDialog title={`Referral from ${account.name}`} description="It goes straight into the enquiry pipeline, tied to this account." triggerLabel="Add referral" triggerSize="md" triggerIcon="plus" action={addReferral} fields={[...(clinical ? [{ name: "referrerId", label: "Referring doctor", type: "select" as const, options: account.contacts.filter((c) => c.type === "DOCTOR").map((c) => ({ value: c.id, label: c.name })) }] : []), ...referralFields({ specialties: lookups.specialtyOptions })]} values={{ city: account.country === "India" ? account.city : null }} hidden={links} submitLabel="Add referral" />
          </>
        )}
        {worksRecords(user.role) && (
          <>
            <FormDialog title="Log an interaction" triggerLabel="Log a call" triggerSize="md" triggerIcon="phone" action={logInteraction} fields={interactionFields(false)} values={{ type: "CALL" }} hidden={links} submitLabel="Log it" />
            <FormDialog title="Add a task" triggerLabel="Task" triggerSize="md" triggerIcon="task" action={createTask} fields={taskFields(lookups.ownerOptions)} values={{ ownerId: user.id, dueAt: dateTimeInputValue(new Date(now.getTime() + DAY_MS)) }} hidden={links} submitLabel="Add" />
          </>
        )}
        {canNetwork && <FormDialog title="Edit account" triggerLabel="Edit" triggerSize="md" triggerIcon="pencil" action={saveAccount} fields={editFields} values={formValues(editFields, account)} hidden={{ id: account.id }} />}
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Referred, last 12 months" value={funnel._count._all} sub={`${pct(funnel._count.walkedInAt, funnel._count._all)} arrived`} href={`/referrals?account=${account.id}`} />
        <KpiTile label="Admissions" value={funnel._count.admittedAt} sub="Last 12 months" />
        <KpiTile label="Billed" value={inrCompact(funnel._sum.revenue ?? 0)} sub="Attributed, last 12 months" />
        <KpiTile label="Open tie-ups" value={account.opportunities.filter((o) => o.stage !== "WON" && o.stage !== "LOST").length} sub={`${agreements.filter((a) => a.state === "ACTIVE" || a.state === "EXPIRING").length} agreements in force`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Agreements" count={agreements.length}>
              {canAgreements && (
                <FormDialog title="New agreement" triggerLabel="Add" triggerIcon="plus" action={saveAgreement} fields={agreementFields({ owners: lookups.ownerOptions, accounts: null })} values={{ type: "MOU", ownerId: account.ownerId ?? user.id, startDate: dateInputValue(now), endDate: dateInputValue(new Date(now.getTime() + 365 * DAY_MS)), title: `${account.name} – MoU` }} hidden={links} submitLabel="Create agreement" />
              )}
            </CardHeader>
            <AgreementsTable rows={agreements} now={now} owners={lookups.ownerOptions} canEdit={canAgreements} showAccount={false} empty="No agreement on record" />
          </Card>

          <Card>
            <CardHeader title="Tie-ups" count={account.opportunities.length}>
              {canTieups && (
                <FormDialog title="New tie-up" triggerLabel="Add" triggerIcon="plus" action={saveOpportunity} fields={opportunityFields({ owners: lookups.ownerOptions, accounts: null })} values={{ type: "CORPORATE_TIEUP", ownerId: account.ownerId ?? user.id, name: `${account.name} – ` }} hidden={links} submitLabel="Create tie-up" />
              )}
            </CardHeader>
            {account.opportunities.length === 0 ? (
              <EmptyState title="No tie-ups yet" hint="Start one when there is something to pursue: a health-check programme, an empanelment, a partnership." />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Tie-up</Th>
                    <Th>Stage</Th>
                    <Th right>Expected value</Th>
                    <Th>Owner</Th>
                  </tr>
                </thead>
                <tbody>
                  {account.opportunities.map((o) => (
                    <Tr key={o.id}>
                      <Td>
                        <Link href={`/tieups/${o.id}`} className="font-semibold text-navy hover:underline">
                          {o.name}
                        </Link>
                        <p className="text-xs text-ink-3">{OPP_TYPE_LABEL[o.type]}</p>
                      </Td>
                      <Td>
                        <Badge tone={OPP_STAGE_TONE[o.stage]}>{OPP_STAGE_LABEL[o.stage]}</Badge>
                      </Td>
                      <Td right>{inrCompact(o.expectedValue)}</Td>
                      <Td>{o.owner?.name ?? "—"}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          <Card>
            <CardHeader title="Recent referrals and enquiries" count={recent.length}>
              <Link href={`/referrals?account=${account.id}`} className="text-[13px] font-semibold text-blue-ink hover:underline">
                See all
              </Link>
            </CardHeader>
            {recent.length === 0 ? (
              <EmptyState title="Nothing has come through this account yet" />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Patient</Th>
                    <Th>Referred by</Th>
                    <Th>Stage</Th>
                    <Th>When</Th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((e) => (
                    <Tr key={e.id}>
                      <Td>
                        <Link href={`/enquiries/${e.id}`} className="font-semibold text-navy hover:underline">
                          {e.name}
                        </Link>
                        <p className="max-w-[16rem] truncate text-xs text-ink-3">{e.interest ?? e.ref}</p>
                      </Td>
                      <Td>{e.referrer?.name ?? "—"}</Td>
                      <Td>
                        <Badge tone={STAGE_TONE[e.stage]}>{STAGE_LABEL[e.stage]}</Badge>
                      </Td>
                      <Td className="whitespace-nowrap">{fmtRelativeDay(e.createdAt, now)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          <Card>
            <CardHeader title="Visits, calls and tasks" count={account.activities.length} />
            <ActivityTimeline readOnly={!worksRecords(user.role)} items={account.activities} now={now} />
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Details" />
            <CardBody>
              <DetailList
                items={[
                  { label: "Owner", value: account.owner?.name },
                  { label: "Territory", value: account.territory?.name },
                  { label: "Phone", value: account.phone ? <a className="num text-blue-ink hover:underline" href={`tel:${account.phone}`}>{account.phone}</a> : "—" },
                  { label: "Email", value: account.email },
                  { label: "Employees", value: account.employeeCount?.toLocaleString("en-IN") },
                  { label: "Since", value: fmtDate(account.createdAt) },
                ]}
              />
              {account.address && <p className="mt-4 whitespace-pre-line text-[13px] text-ink-2">{account.address}</p>}
              {account.notes && <p className="mt-4 whitespace-pre-line rounded-xl bg-shell/70 p-3 text-[13px] text-ink-2">{account.notes}</p>}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="People" count={account.contacts.length}>
              {canNetwork && <FormDialog title="Add a person" triggerLabel="Add" triggerIcon="user" action={saveContact} fields={personFields} values={{ type: "KEY_PERSON", ownerId: account.ownerId ?? user.id }} hidden={links} submitLabel="Add person" />}
            </CardHeader>
            {account.contacts.length === 0 ? (
              <EmptyState title="No one added yet" hint="Add the decision makers and the people you deal with." />
            ) : (
              <ul className="divide-y divide-line">
                {account.contacts.map((c) => {
                  const klass = c.type === "DOCTOR" ? stats.get(c.id).klass : null;
                  return (
                    <li key={c.id} className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5">
                      <div className="min-w-0">
                        {c.type === "DOCTOR" ? (
                          <Link href={`/doctors/${c.id}`} className="text-sm font-semibold text-navy hover:underline">
                            {c.name}
                          </Link>
                        ) : (
                          <p className="text-sm font-semibold text-ink">{c.name}</p>
                        )}
                        <p className="text-xs text-ink-3">{c.type === "DOCTOR" ? (c.specialty?.name ?? "Referring doctor") : (c.designation ?? CONTACT_TYPE_LABEL[c.type])}</p>
                        {c.mobile && (
                          <a href={`tel:${c.mobile}`} className="num text-xs text-blue-ink hover:underline">
                            {c.mobile}
                          </a>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {klass && <Badge tone={CLASS_TONE[klass]}>{CLASS_LABEL[klass]}</Badge>}
                        {canNetwork && c.type !== "DOCTOR" && <FormDialog title="Edit person" triggerLabel="Edit" triggerVariant="ghost" action={saveContact} fields={personFields} values={formValues(personFields, c)} hidden={{ id: c.id, accountId: account.id }} />}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
