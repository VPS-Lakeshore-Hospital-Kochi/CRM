"use server";

import { randomInt } from "node:crypto";
import { z } from "zod";
import { actor, done, fail } from "@/actions/_lib";
import { audit } from "@/lib/audit";
import { hashPassword } from "@/lib/auth/password";
import { can } from "@/lib/auth/rbac";
import { nextEnquiryRef } from "@/lib/data/enquiry-ref";
import { db } from "@/lib/db";
import { f, parseForm } from "@/lib/forms";
import type { AccountType, EnquirySource } from "@/lib/generated/prisma/enums";
import { normaliseMobile } from "@/lib/metrics";
import type { ActionState } from "@/lib/action-state";

/** The source a referral is recorded under, from the kind of organisation it came through. */
function sourceFor(accountType: AccountType | undefined, hasDoctor: boolean): EnquirySource {
  if (hasDoctor) return "DOCTOR_REFERRAL";
  switch (accountType) {
    case "INSURER":
    case "TPA":
    case "GOVT_SCHEME":
      return "INSURANCE";
    case "MVT_FACILITATOR":
    case "INTERNATIONAL_PARTNER":
      return "FACILITATOR";
    case "HOSPITAL":
    case "CLINIC":
    case "NURSING_HOME":
    case "DIAGNOSTIC_CENTRE":
    case "AMBULANCE":
      return "DOCTOR_REFERRAL";
    case "ASSOCIATION":
      return "OTHER";
    default:
      return "CORPORATE";
  }
}

const referralSchema = z.object({
  referrerId: f.optId,
  accountId: f.optId,
  name: f.text(160),
  mobile: f.text(30),
  specialtyId: f.optId,
  city: f.optText(120),
  interest: f.optText(200),
  urgent: f.bool,
  notes: f.optText(),
});

/**
 * A referral captured by staff — typically a BD executive with a doctor, at a GP's clinic or at
 * an insurer's office. It lands in the enquiry pipeline already tied to the partner it came from.
 */
export async function addReferral(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor(null);
  if ("fail" in who) return who.fail;
  if (!can(who.user.role, "network.write") && !can(who.user.role, "enquiries.write")) return fail("Your role does not allow this change.");
  const parsed = parseForm(referralSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { referrerId, mobile, ...rest } = parsed.data;
  if (!referrerId && !rest.accountId) {
    return { ok: false, error: "Choose the referring doctor or organisation.", fieldErrors: { referrerId: "Choose a doctor or an organisation" } };
  }
  const referrer = referrerId ? await db().contact.findUnique({ where: { id: referrerId } }) : null;
  if (referrerId && !referrer) return fail("That referrer no longer exists.");
  const accountId = rest.accountId ?? referrer?.accountId ?? null;
  const account = accountId ? await db().account.findUnique({ where: { id: accountId } }) : null;
  const now = new Date();

  const created = await db().enquiry.create({
    data: {
      ...rest,
      accountId,
      referrerId,
      mobile: normaliseMobile(mobile),
      country: account?.country ?? "India",
      city: rest.city ?? referrer?.city ?? null,
      ref: await nextEnquiryRef(now),
      vertical: account?.vertical ?? "REFERRAL",
      source: sourceFor(account?.type, referrer?.type === "DOCTOR"),
      channel: "STAFF",
      ownerId: who.user.id,
    },
  });
  await audit({ userId: who.user.id, action: "create", entity: "Enquiry", entityId: created.id, summary: `Referral ${created.ref} from ${referrer?.name ?? account?.name}` });
  return done();
}

const feedbackSchema = z.object({ id: f.id, referrerNote: f.text(1500) });

/**
 * Closes the referral loop: records what the referrer was told about their patient. The note is
 * what the doctor reads in the referrer portal.
 */
export async function sendFeedback(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("enquiries.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(feedbackSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { id, referrerNote } = parsed.data;
  const enquiry = await db().enquiry.findUnique({ where: { id }, include: { referrer: true, account: true } });
  if (!enquiry) return fail("That enquiry no longer exists.");
  if (!enquiry.referrerId && !enquiry.accountId) return fail("This enquiry did not come through a referrer.");
  const now = new Date();
  const whom = enquiry.referrer?.name ?? enquiry.account?.name ?? "referrer";

  await db().$transaction([
    db().enquiry.update({ where: { id }, data: { feedbackSentAt: enquiry.feedbackSentAt ?? now, referrerNote } }),
    db().activity.create({
      data: {
        type: "NOTE",
        status: "DONE",
        subject: `Feedback to ${whom}`,
        notes: referrerNote,
        completedAt: now,
        ownerId: who.user.id,
        enquiryId: id,
        contactId: enquiry.referrerId,
        accountId: enquiry.accountId,
      },
    }),
  ]);
  await audit({ userId: who.user.id, action: "feedback", entity: "Enquiry", entityId: id, summary: `${enquiry.ref}: feedback sent to ${whom}` });
  return done();
}

/** Letters and digits that cannot be mistaken for one another when read aloud or copied by hand. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Gives a referring doctor access to the referrer portal, or replaces their access code. The
 * code is shown once, to be passed to the doctor; only its hash is kept.
 */
export async function grantPortalAccess(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("network.write");
  if ("fail" in who) return who.fail;
  const id = String(formData.get("id") ?? "");
  const contact = await db().contact.findUnique({ where: { id } });
  if (!contact || contact.type !== "DOCTOR") return fail("Portal access is for referring doctors.");
  if (!contact.mobile) return fail("Add the doctor's mobile number first: they sign in with it.");
  const sameMobile = await db().contact.count({ where: { mobile: contact.mobile, portalEnabled: true, NOT: { id } } });
  if (sameMobile) return fail("Another doctor with portal access has the same mobile number.");

  const code = Array.from({ length: 10 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
  await db().$transaction([
    db().contact.update({ where: { id }, data: { portalEnabled: true, portalCodeHash: await hashPassword(code) } }),
    // A new code ends every session opened with the old one.
    db().portalSession.deleteMany({ where: { contactId: id } }),
  ]);
  await audit({ userId: who.user.id, action: "portal-access", entity: "Contact", entityId: id, summary: `Portal access code issued for ${contact.name}` });
  return done({ reveal: `${code.slice(0, 5)}-${code.slice(5)}` });
}

export async function revokePortalAccess(id: string): Promise<ActionState> {
  const who = await actor("network.write");
  if ("fail" in who) return who.fail;
  const contact = await db().contact.findUnique({ where: { id }, select: { name: true } });
  if (!contact) return fail("That person no longer exists.");
  await db().$transaction([
    db().contact.update({ where: { id }, data: { portalEnabled: false, portalCodeHash: null } }),
    db().portalSession.deleteMany({ where: { contactId: id } }),
  ]);
  await audit({ userId: who.user.id, action: "portal-access", entity: "Contact", entityId: id, summary: `Portal access switched off for ${contact.name}` });
  return done();
}
