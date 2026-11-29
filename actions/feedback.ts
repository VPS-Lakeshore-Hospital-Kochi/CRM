"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { actor, done, fail } from "@/actions/_lib";
import { audit } from "@/lib/audit";
import { randomToken } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { f, parseForm } from "@/lib/forms";
import type { ActionState } from "@/lib/action-state";

/** Where the app is reached from outside: APP_URL when set, otherwise what this request came in on. */
async function appOrigin(): Promise<string> {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

const TOUCHPOINTS = { "Outpatient visit": "Outpatient visit", Discharge: "Discharge", "Health check": "Health check", "Camp or event": "Camp or event" } as const;

const requestSchema = z.object({ patientId: f.optId, enquiryId: f.optId, touchpoint: f.oneOf(TOUCHPOINTS) });

/**
 * Creates a feedback link for a patient. The link carries a random token and nothing else; it
 * is shown once so it can be sent to the patient on the channel they prefer.
 */
export async function requestFeedback(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("enquiries.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(requestSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { enquiryId, touchpoint } = parsed.data;
  const enquiry = enquiryId ? await db().enquiry.findUnique({ where: { id: enquiryId }, select: { patientId: true, specialtyId: true } }) : null;
  const patientId = parsed.data.patientId ?? enquiry?.patientId ?? null;
  if (!patientId && !enquiryId) return fail("Feedback has to be about a patient or a visit.");
  if (patientId) {
    const patient = await db().patient.findUnique({ where: { id: patientId }, select: { doNotContact: true } });
    if (patient?.doNotContact) return fail("This person has asked not to be contacted.");
  }

  const token = randomToken(18);
  const created = await db().feedback.create({ data: { token, touchpoint, patientId, enquiryId, specialtyId: enquiry?.specialtyId ?? null, createdById: who.user.id } });
  await audit({ userId: who.user.id, action: "create", entity: "Feedback", entityId: created.id, summary: `Feedback requested (${touchpoint})` });

  return done({ reveal: `${await appOrigin()}/f/${token}` });
}

const submitSchema = z.object({
  token: z.string().min(10).max(64),
  score: z.coerce.number({ error: "Choose a number from 0 to 10" }).int().min(0, "Choose a number from 0 to 10").max(10, "Choose a number from 0 to 10"),
  comment: f.optText(2000),
  mayContact: f.bool,
});

/** The patient's answer, from the public feedback page. A link can be answered once. */
export async function submitFeedback(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = parseForm(submitSchema, formData);
  if ("fail" in parsed) return parsed.fail?.fieldErrors?.score ? { ok: false, error: parsed.fail.fieldErrors.score } : parsed.fail;
  const { token, score, comment, mayContact } = parsed.data;
  // Answered only if still unanswered: two submits of the same link cannot both land.
  const updated = await db().feedback.updateMany({ where: { token, submittedAt: null }, data: { score, comment, mayContact, submittedAt: new Date() } });
  if (updated.count === 0) return { ok: false, error: "This link has already been used, or is not valid." };
  return { ok: true };
}

const followUpSchema = z.object({ id: f.id, followUpNote: f.text(1000) });

/** Records that someone got back to a patient about their feedback, and what was said. */
export async function recordFollowUp(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("enquiries.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(followUpSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const feedback = await db().feedback.findUnique({ where: { id: parsed.data.id } });
  if (!feedback?.submittedAt) return fail("That feedback has not been answered yet.");
  const now = new Date();
  await db().$transaction(async (tx) => {
    await tx.feedback.update({ where: { id: feedback.id }, data: { followedUpAt: now, followUpNote: parsed.data.followUpNote } });
    if (feedback.patientId || feedback.enquiryId) {
      await tx.activity.create({
        data: { type: "CALL", status: "DONE", subject: "Follow-up on feedback", notes: parsed.data.followUpNote, completedAt: now, ownerId: who.user.id, patientId: feedback.patientId, enquiryId: feedback.enquiryId },
      });
    }
  });
  await audit({ userId: who.user.id, action: "follow-up", entity: "Feedback", entityId: feedback.id, summary: "Followed up on patient feedback" });
  return done();
}
