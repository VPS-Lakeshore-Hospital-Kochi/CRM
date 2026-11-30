"use server";

import { z } from "zod";
import { actor, done, fail } from "@/actions/_lib";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { nextEnquiryRef } from "@/lib/data/enquiry-ref";
import { f, parseForm } from "@/lib/forms";
import { EnquirySource, EnquiryStage, LostReason, Vertical } from "@/lib/generated/prisma/enums";
import { STAGE_LABEL } from "@/lib/labels";
import { normaliseMobile, timestampsForStage } from "@/lib/metrics";
import type { ActionState } from "@/lib/action-state";

const enquirySchema = z.object({
  id: f.optId,
  name: f.text(160),
  mobile: f.optText(30),
  email: f.optEmail,
  city: f.optText(120),
  country: f.optText(80),
  vertical: f.oneOf(Vertical),
  source: f.oneOf(EnquirySource),
  specialtyId: f.optId,
  interest: f.optText(200),
  campaignId: f.optId,
  referrerId: f.optId,
  accountId: f.optId,
  ownerId: f.optId,
  appointmentAt: f.optDate,
  appointmentDoctor: f.optText(160),
  revenue: f.optInt,
  notes: f.optText(),
});

export async function saveEnquiry(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("enquiries.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(enquirySchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { id, mobile, country, ...rest } = parsed.data;
  const data = { ...rest, mobile: normaliseMobile(mobile), country: country ?? "India" };
  if (!data.mobile && !data.email) return { ok: false, error: "Add a mobile number or an email.", fieldErrors: { mobile: "Needed to reach them" } };

  if (id) {
    await db().enquiry.update({ where: { id }, data });
    await audit({ userId: who.user.id, action: "update", entity: "Enquiry", entityId: id, summary: `Edited enquiry for ${data.name}` });
    return done();
  }
  const now = new Date();
  const created = await db().enquiry.create({
    data: { ...data, ref: await nextEnquiryRef(now), ownerId: data.ownerId ?? who.user.id, appointmentAt: null, appointmentDoctor: null, revenue: null },
  });
  await audit({ userId: who.user.id, action: "create", entity: "Enquiry", entityId: created.id, summary: `New enquiry ${created.ref} for ${created.name}` });
  return done({ redirectTo: `/enquiries/${created.id}` });
}

/** Moves an enquiry along (or back along) the path. Losing one needs a reason: see markEnquiryLost. */
export async function setEnquiryStage(id: string, stage: string): Promise<ActionState> {
  const who = await actor("enquiries.write");
  if ("fail" in who) return who.fail;
  if (!(stage in EnquiryStage) || stage === "LOST") return fail("That is not a stage an enquiry can be moved to here.");
  const next = stage as Exclude<EnquiryStage, "LOST">;
  const enquiry = await db().enquiry.findUnique({ where: { id } });
  if (!enquiry) return fail("That enquiry no longer exists.");
  if (enquiry.stage === next) return done();

  await db().enquiry.update({
    where: { id },
    data: { stage: next, lostReason: null, ownerId: enquiry.ownerId ?? who.user.id, ...timestampsForStage(next, enquiry, new Date()) },
  });
  await audit({ userId: who.user.id, action: "stage", entity: "Enquiry", entityId: id, summary: `${enquiry.ref}: ${STAGE_LABEL[enquiry.stage]} → ${STAGE_LABEL[next]}` });
  return done();
}

const lostSchema = z.object({ id: f.id, lostReason: f.oneOf(LostReason), notes: f.optText() });

export async function markEnquiryLost(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("enquiries.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(lostSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { id, lostReason, notes } = parsed.data;
  const enquiry = await db().enquiry.findUnique({ where: { id } });
  if (!enquiry) return fail("That enquiry no longer exists.");
  const now = new Date();

  await db().$transaction(async (tx) => {
    await tx.enquiry.update({ where: { id }, data: { stage: "LOST", lostReason, ...timestampsForStage("LOST", enquiry, now) } });
    if (notes) await tx.activity.create({ data: { type: "NOTE", status: "DONE", subject: "Marked lost", notes, completedAt: now, ownerId: who.user.id, enquiryId: id } });
  });
  await audit({ userId: who.user.id, action: "stage", entity: "Enquiry", entityId: id, summary: `${enquiry.ref}: marked lost` });
  return done();
}

const appointmentSchema = z.object({ id: f.id, appointmentAt: f.date, appointmentDoctor: f.optText(160) });

/** Records the appointment and, if the enquiry had not got that far, moves it to Appointment. */
export async function bookAppointment(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("enquiries.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(appointmentSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { id, appointmentAt, appointmentDoctor } = parsed.data;
  const enquiry = await db().enquiry.findUnique({ where: { id } });
  if (!enquiry) return fail("That enquiry no longer exists.");
  const advance = enquiry.stage === "NEW" || enquiry.stage === "CONNECTED" || enquiry.stage === "LOST";

  await db().enquiry.update({
    where: { id },
    data: {
      appointmentAt,
      appointmentDoctor,
      ...(advance ? { stage: "APPOINTMENT", lostReason: null, ownerId: enquiry.ownerId ?? who.user.id, ...timestampsForStage("APPOINTMENT", enquiry, new Date()) } : {}),
    },
  });
  await audit({ userId: who.user.id, action: "appointment", entity: "Enquiry", entityId: id, summary: `${enquiry.ref}: appointment recorded` });
  return done();
}

export async function assignEnquiryToMe(id: string): Promise<ActionState> {
  const who = await actor("enquiries.write");
  if ("fail" in who) return who.fail;
  await db().enquiry.update({ where: { id }, data: { ownerId: who.user.id } });
  return done();
}

/**
 * Ties an enquiry to a patient record. Match before create: an existing patient with the same
 * mobile number is reused, so one person never becomes two records.
 */
export async function linkPatient(id: string): Promise<ActionState> {
  const who = await actor("enquiries.write");
  if ("fail" in who) return who.fail;
  const enquiry = await db().enquiry.findUnique({ where: { id } });
  if (!enquiry) return fail("That enquiry no longer exists.");
  if (enquiry.patientId) return done();

  const existing = enquiry.mobile ? await db().patient.findFirst({ where: { mobile: enquiry.mobile }, orderBy: { createdAt: "asc" } }) : null;
  const patient =
    existing ??
    (await db().patient.create({
      data: { name: enquiry.name, mobile: enquiry.mobile, email: enquiry.email, city: enquiry.city, country: enquiry.country },
    }));
  await db().enquiry.update({ where: { id }, data: { patientId: patient.id } });
  await audit({ userId: who.user.id, action: existing ? "link" : "create", entity: "Patient", entityId: patient.id, summary: `${enquiry.ref}: ${existing ? "linked to existing patient" : "created patient"} ${patient.name}` });
  return done();
}
