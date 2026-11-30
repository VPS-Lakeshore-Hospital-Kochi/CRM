import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createTask, logInteraction } from "@/actions/activities";
import { markOpportunityLost, saveAgreement, saveOpportunity } from "@/actions/tieups";
import { ActivityTimeline } from "@/components/activity-timeline";
import { AgreementsTable } from "@/components/agreements-table";
import { TieupPath } from "@/components/tieup-path";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, DetailList } from "@/components/ui/card";
import { FormDialog } from "@/components/ui/form-dialog";
import { PageHeader } from "@/components/ui/page-header";
import { can, worksRecords } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { getLookups } from "@/lib/data/lookups";
import { DAY_MS, dateInputValue, dateTimeInputValue, fmtDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { agreementFields, formValues, interactionFields, opportunityFields, taskFields } from "@/lib/form-fields";
import { inr } from "@/lib/format";
import { OPP_OPEN_STAGES, OPP_STAGE_LABEL, OPP_STAGE_TONE, OPP_TYPE_LABEL } from "@/lib/labels";
import { agreementState } from "@/lib/metrics";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Tie-up" };

export default async function TieupPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const opp = await db().opportunity.findUnique({
    where: { id },
    include: { account: true, owner: true, agreements: { include: { owner: { select: { name: true } } } }, activities: { include: { owner: { select: { name: true } } } } },
  });
  if (!opp) notFound();
  const [lookups, settings] = await Promise.all([getLookups(), getSettings()]);
  const now = new Date();
  const canEdit = can(user.role, "tieups.write");
  const canAgreements = can(user.role, "agreements.write");
  const lost = opp.stage === "LOST";
  const editFields = opportunityFields({ owners: lookups.ownerOptions, accounts: null });
  const links = { opportunityId: opp.id, accountId: opp.accountId };
  const agreements = opp.agreements.map((a) => ({ ...a, state: agreementState(a, now, settings.agreementAlertDays) }));

  return (
    <>
      <PageHeader
        back={{ href: "/tieups", label: "Tie-ups" }}
        title={opp.name}
        sub={
          <>
            <Badge tone={OPP_STAGE_TONE[opp.stage]}>{OPP_STAGE_LABEL[opp.stage]}</Badge>
            <span>{OPP_TYPE_LABEL[opp.type]}</span>
            <Link href={`/accounts/${opp.account.id}`} className="text-blue-ink hover:underline">
              {opp.account.name}
            </Link>
          </>
        }
      >
        {worksRecords(user.role) && (
          <>
            <FormDialog title="Log an interaction" triggerLabel="Log a meeting" triggerVariant="primary" triggerSize="md" triggerIcon="phone" action={logInteraction} fields={interactionFields(false)} values={{ type: "MEETING" }} hidden={links} submitLabel="Log it" />
            <FormDialog title="Add a task" triggerLabel="Task" triggerSize="md" triggerIcon="task" action={createTask} fields={taskFields(lookups.ownerOptions)} values={{ ownerId: opp.ownerId ?? user.id, dueAt: dateTimeInputValue(new Date(now.getTime() + DAY_MS)) }} hidden={links} submitLabel="Add" />
          </>
        )}
        {canEdit && <FormDialog title="Edit tie-up" triggerLabel="Edit" triggerSize="md" triggerIcon="pencil" action={saveOpportunity} fields={editFields} values={formValues(editFields, opp)} hidden={{ id: opp.id, accountId: opp.accountId }} />}
      </PageHeader>

      <Card className="mb-4">
        <CardBody className="flex flex-col gap-3">
          <TieupPath id={opp.id} stages={[...OPP_OPEN_STAGES, "WON" as const].map((s) => ({ value: s, label: OPP_STAGE_LABEL[s] }))} current={opp.stage} closed={lost} disabled={!canEdit} />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
            <p>
              Opened {fmtDate(opp.createdAt)}
              {opp.closedAt && ` · closed ${fmtDate(opp.closedAt)}`}
              {lost && opp.lostReason && ` · ${opp.lostReason}`}
            </p>
            {canEdit && opp.stage !== "WON" && !lost && (
              <FormDialog title="Mark this tie-up lost" triggerLabel="Mark lost" triggerIcon="ban" triggerVariant="ghost" action={markOpportunityLost} fields={[{ name: "lostReason", label: "Why it was lost", type: "textarea", required: true }]} hidden={{ id: opp.id }} submitLabel="Mark lost" />
            )}
            {lost && <p>Click a stage above to reopen it.</p>}
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Agreements" count={agreements.length} hint={opp.stage === "WON" && agreements.length === 0 ? "Won, but no agreement recorded yet" : undefined}>
              {canAgreements && (
                <FormDialog title="Record the agreement" triggerLabel="Add" triggerIcon="plus" triggerVariant={opp.stage === "WON" && agreements.length === 0 ? "soft" : "outline"} action={saveAgreement} fields={agreementFields({ owners: lookups.ownerOptions, accounts: null })} values={{ title: opp.name, type: "MOU", ownerId: opp.ownerId ?? user.id, startDate: dateInputValue(now), endDate: dateInputValue(new Date(now.getTime() + 365 * DAY_MS)) }} hidden={links} submitLabel="Create agreement" />
              )}
            </CardHeader>
            <AgreementsTable rows={agreements} now={now} owners={lookups.ownerOptions} canEdit={canAgreements} showAccount={false} empty="No agreement linked to this tie-up" />
          </Card>
          <Card>
            <CardHeader title="Meetings, calls and tasks" count={opp.activities.length} />
            <ActivityTimeline readOnly={!worksRecords(user.role)} items={opp.activities} now={now} />
          </Card>
        </div>
        <Card className="self-start">
          <CardHeader title="Details" />
          <CardBody>
            <DetailList
              items={[
                { label: "Expected annual value", value: <span className="num">{inr(opp.expectedValue)}</span> },
                { label: "Expected to close", value: fmtDate(opp.expectedClose) },
                { label: "Owner", value: opp.owner?.name },
                { label: "Account", value: <Link className="text-blue-ink hover:underline" href={`/accounts/${opp.account.id}`}>{opp.account.name}</Link> },
              ]}
            />
            {opp.notes && <p className="mt-4 whitespace-pre-line rounded-xl bg-shell/70 p-3 text-[13px] text-ink-2">{opp.notes}</p>}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
