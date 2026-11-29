"use server";

import { z } from "zod";
import { actor, done } from "@/actions/_lib";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { f, parseForm } from "@/lib/forms";
import { normaliseMobile } from "@/lib/metrics";
import type { ActionState } from "@/lib/action-state";

const schema = z.object({
  id: f.optId,
  name: f.text(160),
  mobile: f.optText(30),
  email: f.optEmail,
  mrn: f.optText(40),
  gender: f.optText(20),
  yearOfBirth: f.optInt,
  city: f.optText(120),
  country: f.optText(80),
  preferredChannel: f.optText(40),
  consentMarketing: f.bool,
  doNotContact: f.bool,
  notes: f.optText(),
});

export async function savePatient(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("enquiries.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(schema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { id, mobile, country, ...rest } = parsed.data;
  const year = new Date().getFullYear();
  if (rest.yearOfBirth != null && (rest.yearOfBirth < 1900 || rest.yearOfBirth > year)) {
    return { ok: false, error: "Check the highlighted fields.", fieldErrors: { yearOfBirth: `Between 1900 and ${year}` } };
  }
  const data = { ...rest, mobile: normaliseMobile(mobile), country: country ?? "India" };

  if (rest.mrn) {
    const clash = await db().patient.findFirst({ where: { mrn: rest.mrn, NOT: id ? { id } : undefined }, select: { name: true } });
    if (clash) return { ok: false, error: "Check the highlighted fields.", fieldErrors: { mrn: `Already on ${clash.name}'s record` } };
  }

  if (id) {
    const before = await db().patient.findUnique({ where: { id }, select: { consentMarketing: true } });
    // The consent date records when the person last said yes; it is cleared when they withdraw.
    const consentAt = data.consentMarketing ? (before?.consentMarketing ? undefined : new Date()) : null;
    await db().patient.update({ where: { id }, data: { ...data, consentAt } });
    await audit({ userId: who.user.id, action: "update", entity: "Patient", entityId: id, summary: `Edited patient ${data.name}` });
    return done();
  }
  const created = await db().patient.create({ data: { ...data, consentAt: data.consentMarketing ? new Date() : null } });
  await audit({ userId: who.user.id, action: "create", entity: "Patient", entityId: created.id, summary: `Created patient ${created.name}` });
  return done({ redirectTo: `/patients/${created.id}` });
}
