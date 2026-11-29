"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { verifyPassword } from "@/lib/auth/password";
import { createPortalSession, destroyPortalSession, getPortalDoctor } from "@/lib/auth/portal-session";
import { nextEnquiryRef } from "@/lib/data/enquiry-ref";
import { DAY_MS } from "@/lib/dates";
import { db } from "@/lib/db";
import { f, parseForm } from "@/lib/forms";
import { normaliseMobile } from "@/lib/metrics";
import type { ActionState } from "@/lib/action-state";

/** Failed attempts per mobile number, in memory: slows guessing of access codes. */
const attempts = new Map<string, { count: number; until: number }>();
const MAX_ATTEMPTS = 6;
const WINDOW_MS = 15 * 60_000;
/** More referrals than this from one doctor in a day is treated as a mistake or misuse. */
const DAILY_LIMIT = 40;

export async function portalSignIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const mobile = normaliseMobile(String(formData.get("mobile") ?? ""));
  const code = String(formData.get("code") ?? "").replace(/[^a-z0-9]/gi, "").toUpperCase();
  if (!mobile || !code) return { ok: false, error: "Enter your mobile number and access code." };

  const now = Date.now();
  const record = attempts.get(mobile);
  if (record && record.until > now && record.count >= MAX_ATTEMPTS) return { ok: false, error: "Too many attempts. Try again in a few minutes." };

  const doctor = await db().contact.findFirst({ where: { mobile, type: "DOCTOR", active: true, portalEnabled: true } });
  const valid = doctor?.portalCodeHash ? await verifyPassword(code, doctor.portalCodeHash) : false;
  if (!doctor || !valid) {
    attempts.set(mobile, { count: record && record.until > now ? record.count + 1 : 1, until: now + WINDOW_MS });
    return { ok: false, error: "That mobile number and access code do not match. Ask your Lakeshore contact for a new code." };
  }
  attempts.delete(mobile);
  await createPortalSession(doctor.id);
  await db().contact.update({ where: { id: doctor.id }, data: { portalLastLoginAt: new Date() } });
  await audit({ actor: `portal:${doctor.name}`, action: "portal-sign-in", entity: "Contact", entityId: doctor.id, summary: `${doctor.name} signed in to the referrer portal` });
  redirect("/portal");
}

export async function portalSignOut(): Promise<void> {
  await destroyPortalSession();
  redirect("/portal/sign-in");
}

const referralSchema = z.object({
  name: f.text(160),
  mobile: f.text(30),
  specialtyId: f.optId,
  interest: f.text(200),
  urgent: f.bool,
  notes: f.optText(1000),
});

/** A referral sent by the doctor. It lands with the doctor's relationship owner as a new enquiry. */
export async function submitPortalReferral(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const doctor = await getPortalDoctor();
  if (!doctor) return { ok: false, error: "Your session has ended. Sign in again." };
  const parsed = parseForm(referralSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const mobile = normaliseMobile(parsed.data.mobile);
  if (!mobile || mobile.replace(/\D/g, "").length < 8) return { ok: false, error: "Check the highlighted fields.", fieldErrors: { mobile: "Enter the patient's mobile number" } };

  const now = new Date();
  const today = await db().enquiry.count({ where: { referrerId: doctor.id, channel: "PORTAL", createdAt: { gte: new Date(now.getTime() - DAY_MS) } } });
  if (today >= DAILY_LIMIT) return { ok: false, error: "That is a lot of referrals for one day. Please call your Lakeshore contact." };
  // The same patient sent twice within a day is almost always a double submit.
  const duplicate = await db().enquiry.findFirst({ where: { referrerId: doctor.id, mobile, createdAt: { gte: new Date(now.getTime() - DAY_MS) } }, select: { ref: true } });
  if (duplicate) return { ok: false, error: `You already referred this patient today (${duplicate.ref}).` };

  const account = doctor.accountId ? await db().account.findUnique({ where: { id: doctor.accountId }, select: { vertical: true } }) : null;
  const created = await db().enquiry.create({
    data: {
      ...parsed.data,
      mobile,
      ref: await nextEnquiryRef(now),
      vertical: account?.vertical ?? "REFERRAL",
      source: "DOCTOR_REFERRAL",
      channel: "PORTAL",
      referrerId: doctor.id,
      accountId: doctor.accountId,
      ownerId: doctor.ownerId,
      city: doctor.city,
    },
  });
  await audit({ actor: `portal:${doctor.name}`, action: "create", entity: "Enquiry", entityId: created.id, summary: `Referral ${created.ref} sent through the portal by ${doctor.name}` });
  revalidatePath("/", "layout");
  return { ok: true };
}
