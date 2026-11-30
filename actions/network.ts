"use server";

import { z } from "zod";
import { actor, done } from "@/actions/_lib";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { f, parseForm } from "@/lib/forms";
import { AccountStatus, AccountType, ContactType, Vertical } from "@/lib/generated/prisma/enums";
import { normaliseMobile } from "@/lib/metrics";
import type { ActionState } from "@/lib/action-state";

const accountSchema = z.object({
  id: f.optId,
  name: f.text(200),
  type: f.oneOf(AccountType),
  vertical: f.oneOf(Vertical),
  status: f.oneOf(AccountStatus),
  territoryId: f.optId,
  city: f.optText(120),
  country: f.optText(80),
  phone: f.optText(40),
  email: f.optEmail,
  address: f.optText(500),
  employeeCount: f.optInt,
  ownerId: f.optId,
  notes: f.optText(),
});

export async function saveAccount(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("network.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(accountSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { id, country, ...rest } = parsed.data;
  const data = { ...rest, country: country ?? "India" };

  if (id) {
    await db().account.update({ where: { id }, data });
    await audit({ userId: who.user.id, action: "update", entity: "Account", entityId: id, summary: `Edited account ${data.name}` });
    return done();
  }
  const duplicate = await db().account.findFirst({ where: { name: { equals: data.name, mode: "insensitive" } }, select: { id: true } });
  if (duplicate) return { ok: false, error: "Check the highlighted fields.", fieldErrors: { name: "An account with this name already exists" } };
  const created = await db().account.create({ data: { ...data, ownerId: data.ownerId ?? who.user.id } });
  await audit({ userId: who.user.id, action: "create", entity: "Account", entityId: created.id, summary: `Created account ${created.name}` });
  return done({ redirectTo: `/accounts/${created.id}` });
}

const contactSchema = z.object({
  id: f.optId,
  type: f.oneOf(ContactType),
  name: f.text(160),
  designation: f.optText(160),
  qualification: f.optText(120),
  registrationNo: f.optText(60),
  specialtyId: f.optId,
  accountId: f.optId,
  territoryId: f.optId,
  city: f.optText(120),
  mobile: f.optText(30),
  email: f.optEmail,
  ownerId: f.optId,
  notes: f.optText(),
});

/** A referring doctor or a key person. Doctors open on their own page; others stay on the account. */
export async function saveContact(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("network.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(contactSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { id, mobile, ...rest } = parsed.data;
  const data = { ...rest, mobile: normaliseMobile(mobile) };

  if (id) {
    await db().contact.update({ where: { id }, data });
    await audit({ userId: who.user.id, action: "update", entity: "Contact", entityId: id, summary: `Edited ${data.name}` });
    return done();
  }
  // New people inherit their account's territory when none is given.
  const account = data.accountId ? await db().account.findUnique({ where: { id: data.accountId }, select: { territoryId: true, city: true } }) : null;
  const created = await db().contact.create({
    data: { ...data, territoryId: data.territoryId ?? account?.territoryId ?? null, city: data.city ?? account?.city ?? null, ownerId: data.ownerId ?? who.user.id },
  });
  await audit({ userId: who.user.id, action: "create", entity: "Contact", entityId: created.id, summary: `Added ${created.name}` });
  return done(created.type === "DOCTOR" ? { redirectTo: `/doctors/${created.id}` } : {});
}
