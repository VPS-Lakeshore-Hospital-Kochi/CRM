import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createTask, logInteraction } from "@/actions/activities";
import { assignEnquiryToMe, bookAppointment, linkPatient, markEnquiryLost, saveEnquiry } from "@/actions/enquiries";
import { requestFeedback } from "@/actions/feedback";
import { sendFeedback } from "@/actions/referrals";
import { ActivityTimeline } from "@/components/activity-timeline";
import { EnquiryPath } from "@/components/enquiries/enquiry-path";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, DetailList } from "@/components/ui/card";
import { FormDialog } from "@/components/ui/form-dialog";
import { PageHeader } from "@/components/ui/page-header";
import { can, worksRecords } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { getAccountOptions, getCampaignOptions, getDoctorOptions, getLookups } from "@/lib/data/lookups";
import { dateTimeInputValue, fmtDateTime, fmtRelativeDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { APPOINTMENT_FIELDS, FEEDBACK_FIELDS, LOST_FIELDS, enquiryFields, formValues, interactionFields, taskFields } from "@/lib/form-fields";
import { inr } from "@/lib/format";
import { LOST_REASON_LABEL, SOURCE_LABEL, STAGE_LABEL, STAGE_TONE, VERTICAL_LABEL } from "@/lib/labels";
import { STAGE_PATH, responseState } from "@/lib/metrics";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Enquiry" };

export default async function EnquiryPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const enquiry = await db().enquiry.findUnique({
    where: { id },
    include: {
      owner: true,
      specialty: true,
      campaign: true,
      event: true,
      referrer: true,
      account: true,
      patient: true,
      activities: { include: { owner: { select: { name: true } } } },
    },
  });
  if (!enquiry) notFound();

  const [lookups, settings, campaigns, doctors, accounts] = await Promise.all([getLookups(), getSettings(), getCampaignOptions(), getDoctorOptions(), getAccountOptions()]);
  const now = new Date();
  const canEdit = can(user.role, "enquiries.write");
  const target = enquiry.country === "India" ? settings.responseHours : settings.responseHoursInternational;
  const response = responseState(enquiry, now, target);
  const lost = enquiry.stage === "LOST";
  const hidden = { enquiryId: enquiry.id, ...(enquiry.patientId ? { patientId: enquiry.patientId } : {}) };
  // A campaign that has aged out of the picker must still be selectable on the enquiry it produced.
  const campaignOptions = enquiry.campaign && !campaigns.some((c) => c.value === enquiry.campaignId) ? [{ value: enquiry.campaign.id, label: enquiry.campaign.name }, ...campaigns] : campaigns;

  const editFields = enquiryFields({ owners: lookups.ownerOptions, specialties: lookups.specialtyOptions, campaigns: campaignOptions, doctors, accounts }, true);

  return (
    <>
      <PageHeader
        back={{ href: "/enquiries", label: "Enquiries" }}
        title={enquiry.name}
        sub={
          <>
            <span className="num">{enquiry.ref}</span>
            <Badge tone={STAGE_TONE[enquiry.stage]}>{STAGE_LABEL[enquiry.stage]}</Badge>
            {lost && enquiry.lostReason && <span>· {LOST_REASON_LABEL[enquiry.lostReason]}</span>}
            {response === "BREACHED" && <Badge tone="crit">Past the {target} h response target</Badge>}
            {response === "WITHIN" && <Badge tone="warn">Awaiting first response</Badge>}
          </>
        }
      >
        {canEdit && (
          <>
            <FormDialog title="Log an interaction" triggerLabel="Log a call" triggerIcon="phone" triggerVariant="primary" triggerSize="md" action={logInteraction} fields={interactionFields(enquiry.stage === "NEW")} values={{ type: "CALL", subject: enquiry.stage === "NEW" ? "First response" : "Follow-up call", connected: enquiry.stage === "NEW" }} hidden={hidden} submitLabel="Log it" />
            <FormDialog title="Book an appointment" triggerLabel="Appointment" triggerSize="md" action={bookAppointment} fields={APPOINTMENT_FIELDS} values={{ appointmentAt: dateTimeInputValue(enquiry.appointmentAt), appointmentDoctor: enquiry.appointmentDoctor }} hidden={{ id: enquiry.id }} />
            <FormDialog title="Add a follow-up" triggerLabel="Follow-up" triggerIcon="task" triggerSize="md" action={createTask} fields={taskFields(lookups.ownerOptions)} values={{ subject: `Call back ${enquiry.name}`, ownerId: enquiry.ownerId ?? user.id, dueAt: dateTimeInputValue(new Date(now.getTime() + 86_400_000)) }} hidden={hidden} submitLabel="Add" />
            {enquiry.walkedInAt && !enquiry.patient?.doNotContact && (
              <FormDialog title="Request feedback" description="Creates a link to send to the patient. It can be answered once." triggerLabel="Feedback link" triggerSize="md" triggerIcon="check" action={requestFeedback} fields={[{ name: "touchpoint", label: "Asking after", type: "select", required: true, options: ["Outpatient visit", "Discharge", "Health check", "Camp or event"].map((v) => ({ value: v, label: v })), wide: true }]} values={{ touchpoint: enquiry.admittedAt ? "Discharge" : "Outpatient visit" }} hidden={{ enquiryId: enquiry.id }} submitLabel="Create link" />
            )}
            <FormDialog
              title="Edit enquiry"
              triggerLabel="Edit"
              triggerIcon="pencil"
              triggerSize="md"
              action={saveEnquiry}
              fields={editFields}
              values={formValues(editFields, enquiry)}
              hidden={{ id: enquiry.id }}
            />
          </>
        )}
      </PageHeader>

      <Card className="mb-4">
        <CardBody className="flex flex-col gap-3">
          <EnquiryPath id={enquiry.id} stages={STAGE_PATH.map((s) => ({ value: s, label: STAGE_LABEL[s] }))} current={enquiry.stage} closed={lost} disabled={!canEdit} />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
            <p>
              Received {fmtDateTime(enquiry.createdAt)}
              {enquiry.connectedAt && ` · connected ${fmtDateTime(enquiry.connectedAt)}`}
              {enquiry.walkedInAt && ` · walked in ${fmtDateTime(enquiry.walkedInAt)}`}
              {enquiry.admittedAt && ` · admitted ${fmtDateTime(enquiry.admittedAt)}`}
            </p>
            {canEdit && !lost && enquiry.stage !== "ADMITTED" && (
              <FormDialog title="Mark this enquiry lost" triggerLabel="Mark lost" triggerIcon="ban" triggerVariant="ghost" action={markEnquiryLost} fields={LOST_FIELDS} hidden={{ id: enquiry.id }} submitLabel="Mark lost" />
            )}
            {lost && <p>Click a stage above to reopen it.</p>}
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Details" />
            <CardBody>
              <DetailList
                items={[
                  { label: "Mobile", value: enquiry.mobile ? <a className="num text-blue-ink hover:underline" href={`tel:${enquiry.mobile}`}>{enquiry.mobile}</a> : "—" },
                  { label: "Place", value: [enquiry.city, enquiry.country !== "India" ? enquiry.country : null].filter(Boolean).join(", ") || "—" },
                  { label: "Asked about", value: enquiry.interest },
                  { label: "Speciality", value: enquiry.specialty?.name },
                  { label: "Appointment", value: enquiry.appointmentAt ? `${fmtDateTime(enquiry.appointmentAt)}${enquiry.appointmentDoctor ? ` · ${enquiry.appointmentDoctor}` : ""}` : "Not booked" },
                  { label: "Billed amount", value: enquiry.revenue != null ? <span className="num">{inr(enquiry.revenue)}</span> : "—" },
                  {
                    label: "Owner",
                    value: enquiry.owner ? (
                      enquiry.owner.name
                    ) : (
                      <span className="flex items-center gap-2">
                        <span className="text-crimson">Unassigned</span>
                        {canEdit && <ActionButton action={assignEnquiryToMe.bind(null, enquiry.id)} variant="soft">Take it</ActionButton>}
                      </span>
                    ),
                  },
                  { label: "Email", value: enquiry.email },
                ]}
              />
              {enquiry.notes && <p className="mt-4 whitespace-pre-line rounded-xl bg-shell/70 p-3 text-[13px] text-ink-2">{enquiry.notes}</p>}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Timeline" count={enquiry.activities.length} />
            <ActivityTimeline readOnly={!worksRecords(user.role)} items={enquiry.activities} now={now} empty="No calls or notes yet." />
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Where it came from" />
            <CardBody>
              <DetailList
                items={[
                  { label: "Vertical", value: VERTICAL_LABEL[enquiry.vertical] },
                  { label: "Source", value: SOURCE_LABEL[enquiry.source] },
                  { label: "Campaign", value: enquiry.campaign ? <Link className="text-blue-ink hover:underline" href={`/campaigns/${enquiry.campaign.id}`}>{enquiry.campaign.name}</Link> : "—" },
                  { label: "Event", value: enquiry.event ? <Link className="text-blue-ink hover:underline" href={`/events/${enquiry.event.id}`}>{enquiry.event.name}</Link> : "—" },
                  { label: "Account", value: enquiry.account ? <Link className="text-blue-ink hover:underline" href={`/accounts/${enquiry.account.id}`}>{enquiry.account.name}</Link> : "—" },
                ]}
              />
            </CardBody>
          </Card>

          {(enquiry.referrer || enquiry.account) && (
            <Card>
              <CardHeader title="Referral" hint={enquiry.channel === "PORTAL" ? "Sent through the referrer portal" : undefined}>
                {enquiry.urgent && <Badge tone="crit">Urgent</Badge>}
              </CardHeader>
              <CardBody className="space-y-3">
                <p className="text-sm">
                  Came through{" "}
                  {enquiry.referrer ? (
                    <Link className="font-semibold text-blue-ink hover:underline" href={enquiry.referrer.type === "DOCTOR" ? `/doctors/${enquiry.referrer.id}` : `/accounts/${enquiry.referrer.accountId ?? ""}`}>
                      {enquiry.referrer.name}
                    </Link>
                  ) : (
                    <Link className="font-semibold text-blue-ink hover:underline" href={`/accounts/${enquiry.account!.id}`}>
                      {enquiry.account!.name}
                    </Link>
                  )}
                  {enquiry.referrer?.city && <span className="text-ink-3"> · {enquiry.referrer.city}</span>}
                </p>
                {enquiry.feedbackSentAt ? (
                  <div className="space-y-2">
                    <p className="flex items-center gap-2 text-[13px] text-ink-2">
                      <Badge tone="good">Feedback sent</Badge> {fmtRelativeDay(enquiry.feedbackSentAt, now)}
                    </p>
                    {enquiry.referrerNote && <p className="whitespace-pre-line rounded-xl bg-shell/70 p-3 text-[13px] text-ink-2">{enquiry.referrerNote}</p>}
                  </div>
                ) : enquiry.walkedInAt ? (
                  <p className="text-[13px] text-ink-2">
                    <Badge tone="warn">Feedback due</Badge> The referrer has not been told what happened to their patient.
                  </p>
                ) : (
                  <p className="text-[13px] text-ink-3">Feedback becomes due once the patient has visited.</p>
                )}
                {canEdit && (
                  <FormDialog
                    title="Feedback to the referrer"
                    description="Record what they were told. A referring doctor reads this in the referrer portal."
                    triggerLabel={enquiry.feedbackSentAt ? "Update feedback" : "Send feedback"}
                    triggerVariant={enquiry.feedbackSentAt || !enquiry.walkedInAt ? "outline" : "soft"}
                    triggerIcon="check"
                    action={sendFeedback}
                    fields={FEEDBACK_FIELDS}
                    values={{ referrerNote: enquiry.referrerNote }}
                    hidden={{ id: enquiry.id }}
                    submitLabel="Save feedback"
                  />
                )}
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title="Patient record" />
            <CardBody>
              {enquiry.patient ? (
                <div className="text-sm">
                  <Link className="font-semibold text-blue-ink hover:underline" href={`/patients/${enquiry.patient.id}`}>
                    {enquiry.patient.name}
                  </Link>
                  <p className="num text-xs text-ink-3">{enquiry.patient.mrn ? `MRN ${enquiry.patient.mrn}` : "No hospital number yet"}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-[13px] text-ink-2">Not linked to a patient. Linking looks for an existing patient with this mobile number before creating one.</p>
                  {canEdit && <ActionButton action={linkPatient.bind(null, enquiry.id)} variant="soft">Link or create patient</ActionButton>}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
