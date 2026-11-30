import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addAttendee, raiseAttendeeEnquiry, removeAttendee, saveEvent } from "@/actions/marketing";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, DetailList } from "@/components/ui/card";
import { FormDialog } from "@/components/ui/form-dialog";
import { KpiTile } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { can } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { getAccountOptions, getCampaignOptions, getDoctorOptions, getLookups } from "@/lib/data/lookups";
import { fmtDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { eventFields, formValues } from "@/lib/form-fields";
import { inr } from "@/lib/format";
import { EVENT_STATUS_LABEL, EVENT_STATUS_TONE, EVENT_TYPE_LABEL, STAGE_LABEL, STAGE_TONE } from "@/lib/labels";

export const metadata: Metadata = { title: "Event" };

const DOCTOR_EVENTS = ["CME", "FOCUS_GROUP", "CONFERENCE"];

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const event = await db().event.findUnique({
    where: { id },
    include: {
      owner: true,
      territory: true,
      specialty: true,
      account: true,
      campaign: true,
      attendees: { orderBy: { createdAt: "asc" }, include: { contact: { select: { id: true, name: true, city: true, specialty: { select: { name: true } } } }, enquiry: { select: { id: true, stage: true } } } },
      _count: { select: { enquiries: true } },
    },
  });
  if (!event) notFound();
  const [lookups, accounts, campaigns, doctors] = await Promise.all([getLookups(), getAccountOptions(), getCampaignOptions(), getDoctorOptions()]);
  const now = new Date();
  const canEdit = can(user.role, "events.write");
  const forDoctors = DOCTOR_EVENTS.includes(event.type);
  const fields = eventFields({
    owners: lookups.ownerOptions,
    specialties: lookups.specialtyOptions,
    territories: lookups.territoryOptions,
    accounts,
    campaigns: event.campaign && !campaigns.some((c) => c.value === event.campaignId) ? [{ value: event.campaign.id, label: event.campaign.name }, ...campaigns] : campaigns,
  });
  const walkIns = event.attendees.filter((a) => a.enquiry && ["WALKED_IN", "ADMITTED"].includes(a.enquiry.stage)).length;
  const needsOutcome = event.status === "PLANNED" && event.date < now;

  return (
    <>
      <PageHeader
        back={{ href: "/events", label: "Events" }}
        title={event.name}
        sub={
          <>
            <Badge tone={needsOutcome ? "warn" : EVENT_STATUS_TONE[event.status]}>{needsOutcome ? "Outcome not recorded" : EVENT_STATUS_LABEL[event.status]}</Badge>
            <span>{EVENT_TYPE_LABEL[event.type]}</span>
            <span>{fmtDateTime(event.date)}</span>
          </>
        }
      >
        {canEdit && (
          <FormDialog
            title={needsOutcome ? "Record the outcome" : "Edit event"}
            description={needsOutcome ? "How many came, how many were screened, and what it cost." : undefined}
            triggerLabel={needsOutcome ? "Record outcome" : "Edit"}
            triggerVariant="primary"
            triggerSize="md"
            triggerIcon={needsOutcome ? "check" : "pencil"}
            action={saveEvent}
            fields={fields}
            values={{ ...formValues(fields, event), ...(needsOutcome ? { status: "COMPLETED" } : {}) }}
            hidden={{ id: event.id }}
          />
        )}
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Attended" value={event.attendeeCount ?? "—"} sub={event.expectedAttendees != null ? `${event.expectedAttendees} expected` : "No estimate"} />
        <KpiTile label={forDoctors ? "Doctors on the list" : "Screened"} value={forDoctors ? event.attendees.filter((a) => a.contact).length : (event.screenedCount ?? "—")} sub={forDoctors ? "Recorded by name" : "People screened"} />
        <KpiTile label="Enquiries raised" value={event._count.enquiries} sub={event._count.enquiries ? `${walkIns} have visited the hospital` : "None yet"} />
        <KpiTile label="Spent" value={event.actualSpend != null ? inr(event.actualSpend) : "—"} sub={event.budget != null ? `${inr(event.budget)} budget` : "No budget set"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card className="self-start">
          <CardHeader title={forDoctors ? "Doctors who attended" : "People met"} count={event.attendees.length} hint={forDoctors ? undefined : "Record those who asked to be called, and raise an enquiry for each"}>
            {canEdit && (
              <FormDialog
                title="Add an attendee"
                triggerLabel="Add"
                triggerIcon="user"
                action={addAttendee}
                fields={
                  forDoctors
                    ? [
                        { name: "contactId", label: "Doctor", type: "select", required: true, options: doctors, wide: true },
                        { name: "notes", label: "Notes", type: "textarea" },
                      ]
                    : [
                        { name: "name", label: "Name", required: true },
                        { name: "mobile", label: "Mobile", type: "tel" },
                        { name: "notes", label: "What they asked about", wide: true },
                        { name: "raiseEnquiry", label: "Raise an enquiry, so the desk calls them", type: "checkbox", wide: true },
                      ]
                }
                values={{ raiseEnquiry: true }}
                hidden={{ eventId: event.id }}
                submitLabel="Add"
              />
            )}
          </CardHeader>
          {event.attendees.length === 0 ? (
            <EmptyState title="No one recorded yet" hint={forDoctors ? "Add the doctors who came, so their engagement shows on their record." : "Add the people who want a call back."} />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Name</Th>
                  <Th>{forDoctors ? "Speciality" : "Mobile"}</Th>
                  <Th>{forDoctors ? "Town" : "Enquiry"}</Th>
                  {canEdit && <Th />}
                </tr>
              </thead>
              <tbody>
                {event.attendees.map((a) => (
                  <Tr key={a.id}>
                    <Td>
                      {a.contact ? (
                        <Link href={`/doctors/${a.contact.id}`} className="font-semibold text-navy hover:underline">
                          {a.contact.name}
                        </Link>
                      ) : (
                        <span className="font-semibold">{a.name}</span>
                      )}
                      {a.notes && <p className="max-w-[18rem] truncate text-xs text-ink-3">{a.notes}</p>}
                    </Td>
                    <Td className="num">{a.contact ? (a.contact.specialty?.name ?? "—") : (a.mobile ?? "—")}</Td>
                    <Td>
                      {a.contact ? (
                        (a.contact.city ?? "—")
                      ) : a.enquiry ? (
                        <Link href={`/enquiries/${a.enquiry.id}`}>
                          <Badge tone={STAGE_TONE[a.enquiry.stage]}>{STAGE_LABEL[a.enquiry.stage]}</Badge>
                        </Link>
                      ) : canEdit ? (
                        <ActionButton action={raiseAttendeeEnquiry.bind(null, a.id)} variant="soft">
                          Raise enquiry
                        </ActionButton>
                      ) : (
                        <span className="text-ink-3">None</span>
                      )}
                    </Td>
                    {canEdit && (
                      <Td right>
                        <ActionButton action={removeAttendee.bind(null, a.id)} variant="ghost" confirm="Remove?">
                          Remove
                        </ActionButton>
                      </Td>
                    )}
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        <Card className="self-start">
          <CardHeader title="Details" />
          <CardBody>
            <DetailList
              items={[
                { label: "Venue", value: [event.venue, event.city].filter(Boolean).join(", ") || "—" },
                { label: "Territory", value: event.territory?.name },
                { label: "Speciality", value: event.specialty?.name },
                { label: "Owner", value: event.owner?.name },
                { label: "Host", value: event.account ? <Link className="text-blue-ink hover:underline" href={`/accounts/${event.account.id}`}>{event.account.name}</Link> : "—" },
                { label: "Campaign", value: event.campaign ? <Link className="text-blue-ink hover:underline" href={`/campaigns/${event.campaign.id}`}>{event.campaign.name}</Link> : "—" },
              ]}
            />
            {event.notes && <p className="mt-4 whitespace-pre-line rounded-xl bg-shell/70 p-3 text-[13px] text-ink-2">{event.notes}</p>}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
