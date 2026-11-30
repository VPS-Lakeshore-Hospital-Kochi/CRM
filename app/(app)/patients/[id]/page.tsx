import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { logInteraction } from "@/actions/activities";
import { requestFeedback } from "@/actions/feedback";
import { savePatient } from "@/actions/patients";
import { ActivityTimeline } from "@/components/activity-timeline";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, DetailList } from "@/components/ui/card";
import { FormDialog } from "@/components/ui/form-dialog";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { can, worksRecords } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { fmtDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { PATIENT_FIELDS, formValues, interactionFields } from "@/lib/form-fields";
import { inr } from "@/lib/format";
import { SOURCE_LABEL, STAGE_LABEL, STAGE_TONE } from "@/lib/labels";

export const metadata: Metadata = { title: "Patient" };

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const patient = await db().patient.findUnique({
    where: { id },
    include: {
      enquiries: { orderBy: { createdAt: "desc" }, include: { specialty: true, referrer: { select: { id: true, name: true } }, campaign: { select: { name: true } } } },
      activities: { include: { owner: { select: { name: true } } } },
    },
  });
  if (!patient) notFound();
  const now = new Date();
  const canEdit = can(user.role, "enquiries.write");
  const age = patient.yearOfBirth ? now.getFullYear() - patient.yearOfBirth : null;
  const revenue = patient.enquiries.reduce((sum, e) => sum + (e.revenue ?? 0), 0);

  return (
    <>
      <PageHeader
        back={{ href: "/patients", label: "Patients" }}
        title={patient.name}
        sub={
          <>
            {patient.mrn ? <span className="num">MRN {patient.mrn}</span> : <span>No hospital number yet</span>}
            {patient.doNotContact && <Badge tone="crit">Do not contact</Badge>}
          </>
        }
      >
        {canEdit && (
          <>
            <FormDialog title="Log an interaction" triggerLabel="Log a call" triggerIcon="phone" triggerVariant="primary" triggerSize="md" action={logInteraction} fields={interactionFields(false)} values={{ type: "CALL" }} hidden={{ patientId: patient.id }} submitLabel="Log it" />
            {!patient.doNotContact && (
              <FormDialog title="Request feedback" description="Creates a link to send to the patient. It can be answered once." triggerLabel="Feedback link" triggerSize="md" triggerIcon="check" action={requestFeedback} fields={[{ name: "touchpoint", label: "Asking after", type: "select", required: true, options: ["Outpatient visit", "Discharge", "Health check", "Camp or event"].map((v) => ({ value: v, label: v })), wide: true }]} values={{ touchpoint: "Outpatient visit" }} hidden={{ patientId: patient.id }} submitLabel="Create link" />
            )}
            <FormDialog title="Edit patient" triggerLabel="Edit" triggerIcon="pencil" triggerSize="md" action={savePatient} fields={PATIENT_FIELDS} values={formValues(PATIENT_FIELDS, patient)} hidden={{ id: patient.id }} />
          </>
        )}
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="About" />
            <CardBody>
              <DetailList
                items={[
                  { label: "Mobile", value: patient.mobile ? <a className="num text-blue-ink hover:underline" href={`tel:${patient.mobile}`}>{patient.mobile}</a> : "—" },
                  { label: "Email", value: patient.email },
                  { label: "Age", value: age != null ? `${age} · ${patient.gender ?? "—"}` : patient.gender },
                  { label: "Place", value: [patient.city, patient.country !== "India" ? patient.country : null].filter(Boolean).join(", ") || "—" },
                ]}
              />
              {patient.notes && <p className="mt-4 whitespace-pre-line rounded-xl bg-shell/70 p-3 text-[13px] text-ink-2">{patient.notes}</p>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Consent and contact" hint="Recorded for the Digital Personal Data Protection Act" />
            <CardBody>
              <DetailList
                items={[
                  { label: "Marketing", value: patient.consentMarketing ? <Badge tone="good">Agreed{patient.consentAt ? ` · ${fmtDate(patient.consentAt)}` : ""}</Badge> : <Badge tone="outline">Not given</Badge> },
                  { label: "Prefers", value: patient.preferredChannel },
                  { label: "Do not contact", value: patient.doNotContact ? <Badge tone="crit">Yes</Badge> : "No" },
                  { label: "Billed to date", value: <span className="num">{revenue ? inr(revenue) : "—"}</span> },
                ]}
              />
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Enquiries and visits" count={patient.enquiries.length} />
            {patient.enquiries.length === 0 ? (
              <EmptyState title="No enquiries linked" />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Reference</Th>
                    <Th>Asked about</Th>
                    <Th>Came through</Th>
                    <Th>Stage</Th>
                    <Th right>Billed</Th>
                  </tr>
                </thead>
                <tbody>
                  {patient.enquiries.map((e) => (
                    <Tr key={e.id}>
                      <Td>
                        <Link href={`/enquiries/${e.id}`} className="num font-semibold text-navy hover:underline">
                          {e.ref}
                        </Link>
                        <p className="text-xs text-ink-3">{fmtDate(e.createdAt)}</p>
                      </Td>
                      <Td>
                        <p>{e.interest ?? "—"}</p>
                        <p className="text-xs text-ink-3">{e.specialty?.name}</p>
                      </Td>
                      <Td>
                        <p>{SOURCE_LABEL[e.source]}</p>
                        <p className="text-xs text-ink-3">{e.referrer?.name ?? e.campaign?.name ?? ""}</p>
                      </Td>
                      <Td>
                        <Badge tone={STAGE_TONE[e.stage]}>{STAGE_LABEL[e.stage]}</Badge>
                      </Td>
                      <Td right>{e.revenue != null ? inr(e.revenue) : "—"}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
          <Card>
            <CardHeader title="Interactions" count={patient.activities.length} />
            <ActivityTimeline readOnly={!worksRecords(user.role)} items={patient.activities} now={now} />
          </Card>
        </div>
      </div>
    </>
  );
}
