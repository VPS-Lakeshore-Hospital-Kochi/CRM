import Image from "next/image";
import { LogOut } from "lucide-react";
import { portalSignOut, submitPortalReferral } from "@/actions/portal";
import { Badge, type Tone } from "@/components/ui/badge";
import { FormDialog } from "@/components/ui/form-dialog";
import { requirePortalDoctor } from "@/lib/auth/portal-session";
import { fmtDate, fmtDateTime, startOfMonth } from "@/lib/dates";
import { db } from "@/lib/db";
import type { FieldDef } from "@/components/ui/form-dialog";

/** What a referrer is told about each stage: plain words, and nothing about billing. */
function statusOf(r: { stage: string; lostReason: string | null; appointmentAt: Date | null; walkedInAt: Date | null; admittedAt: Date | null }): { label: string; tone: Tone; detail: string } {
  switch (r.stage) {
    case "NEW":
      return { label: "Received", tone: "info", detail: "We will call the patient shortly." };
    case "CONNECTED":
      return { label: "In touch", tone: "info", detail: "We have spoken to the patient and are arranging the visit." };
    case "APPOINTMENT":
      return { label: "Appointment booked", tone: "warn", detail: r.appointmentAt ? `Booked for ${fmtDateTime(r.appointmentAt)}.` : "The visit has been booked." };
    case "WALKED_IN":
      return { label: "Seen", tone: "brand", detail: `Seen at the hospital on ${fmtDate(r.walkedInAt)}.` };
    case "ADMITTED":
      return { label: "Admitted", tone: "good", detail: `Admitted on ${fmtDate(r.admittedAt)}.` };
    default:
      return { label: "Did not come", tone: "neutral", detail: r.lostReason === "NOT_REACHABLE" ? "We could not reach the patient on the number given." : "The patient decided not to come at this time." };
  }
}

const maskMobile = (mobile: string | null) => (mobile ? `${"•".repeat(Math.max(0, mobile.length - 4))}${mobile.slice(-4)}` : "");

export default async function PortalHome() {
  const doctor = await requirePortalDoctor();
  const now = new Date();
  // Only this doctor's referrals, and only the fields a referrer may see.
  const [referrals, specialties, owner] = await Promise.all([
    db().enquiry.findMany({
      where: { referrerId: doctor.id },
      orderBy: { createdAt: "desc" },
      take: 60,
      select: { id: true, ref: true, name: true, mobile: true, interest: true, urgent: true, stage: true, lostReason: true, createdAt: true, appointmentAt: true, walkedInAt: true, admittedAt: true, feedbackSentAt: true, referrerNote: true, specialty: { select: { name: true } } },
    }),
    db().specialty.findMany({ where: { active: true }, orderBy: { sort: "asc" }, select: { id: true, name: true } }),
    doctor.ownerId ? db().user.findUnique({ where: { id: doctor.ownerId }, select: { name: true } }) : null,
  ]);
  const monthStart = startOfMonth(now);
  const thisMonth = referrals.filter((r) => r.createdAt >= monthStart).length;
  const inProgress = referrals.filter((r) => ["NEW", "CONNECTED", "APPOINTMENT"].includes(r.stage)).length;
  const withNote = referrals.filter((r) => r.referrerNote).length;

  const fields: FieldDef[] = [
    { name: "name", label: "Patient's name", required: true },
    { name: "mobile", label: "Patient's mobile", type: "tel", required: true },
    { name: "specialtyId", label: "Speciality", type: "select", options: specialties.map((s) => ({ value: s.id, label: s.name })) },
    { name: "interest", label: "Referred for", required: true, placeholder: "In a few words" },
    { name: "urgent", label: "Urgent — please see this patient quickly", type: "checkbox", wide: true },
    { name: "notes", label: "Anything the team should know", type: "textarea" },
  ];

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16">
      <header className="flex items-center justify-between gap-3 py-4">
        <Image src="/brand/logo.png" alt="VPS Lakeshore" width={466} height={142} priority className="h-9 w-auto" />
        <form action={portalSignOut}>
          <button type="submit" className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-navy hover:bg-navy-tint">
            <LogOut size={15} aria-hidden /> Sign out
          </button>
        </form>
      </header>

      <section className="rounded-2xl bg-navy p-5 text-white sm:p-7">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/60">Referrer portal</p>
        <h1 className="mt-1.5 text-[26px] font-light leading-tight">{doctor.name}</h1>
        <p className="mt-1 text-sm text-white/75">{owner ? `Your Lakeshore contact is ${owner.name}.` : "Thank you for referring to VPS Lakeshore."}</p>
        <div className="mt-5">
          <FormDialog
            title="Refer a patient"
            description="We will call the patient, arrange the visit, and tell you what happened."
            triggerLabel="Refer a patient"
            triggerVariant="outline"
            triggerSize="md"
            triggerIcon="plus"
            triggerClassName="border-transparent"
            action={submitPortalReferral}
            fields={fields}
            submitLabel="Send referral"
          />
        </div>
      </section>

      <dl className="mt-3 grid grid-cols-3 gap-3">
        {[
          ["Referred this month", thisMonth],
          ["Being arranged", inProgress],
          ["With an update for you", withNote],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-line bg-card p-3.5 shadow-card">
            <dt className="text-xs text-ink-2">{label}</dt>
            <dd className="num mt-1 text-2xl font-light text-navy">{value}</dd>
          </div>
        ))}
      </dl>

      <h2 className="mb-2 mt-7 text-[15px] font-semibold text-ink">Your patients</h2>
      {referrals.length === 0 ? (
        <div className="rounded-2xl border border-line bg-card px-5 py-10 text-center shadow-card">
          <p className="text-sm font-semibold">No referrals yet</p>
          <p className="mt-1 text-[13px] text-ink-3">When you refer a patient, you can follow their care here.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {referrals.map((r) => {
            const status = statusOf(r);
            return (
              <li key={r.id} className="rounded-2xl border border-line bg-card p-4 shadow-card">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-ink">
                      {r.name}
                      {r.urgent && <Badge tone="crit" className="ml-2 align-middle">Urgent</Badge>}
                    </p>
                    <p className="text-xs text-ink-3">
                      Referred {fmtDate(r.createdAt)} · <span className="num">{maskMobile(r.mobile)}</span> · <span className="num">{r.ref}</span>
                    </p>
                  </div>
                  <Badge tone={status.tone}>{status.label}</Badge>
                </div>
                <p className="mt-2 text-[13.5px] text-ink-2">
                  {[r.specialty?.name, r.interest].filter(Boolean).join(" · ")}
                </p>
                <p className="mt-1 text-[13.5px] text-ink">{status.detail}</p>
                {r.referrerNote && (
                  <div className="mt-3 rounded-xl border-l-2 border-blue bg-blue-tint/60 px-3.5 py-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-ink">From the hospital{r.feedbackSentAt ? ` · ${fmtDate(r.feedbackSentAt)}` : ""}</p>
                    <p className="mt-1 whitespace-pre-line text-[13.5px] text-ink">{r.referrerNote}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-8 text-center text-xs text-ink-3">For emergencies, call the hospital directly.</p>
    </div>
  );
}
