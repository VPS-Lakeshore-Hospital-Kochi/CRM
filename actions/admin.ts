"use server";

import { z } from "zod";
import { actor, done, fail } from "@/actions/_lib";
import { audit } from "@/lib/audit";
import { hashPassword, passwordProblem, randomToken, sha256 } from "@/lib/auth/password";
import { parseMonthKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { f, parseForm } from "@/lib/forms";
import { Role, TargetMetric, Vertical } from "@/lib/generated/prisma/enums";
import { saveSetting } from "@/lib/settings";
import type { ActionState } from "@/lib/action-state";

const userSchema = z.object({
  id: f.optId,
  name: f.text(160),
  email: z.email("Enter a valid email").max(200),
  role: f.oneOf(Role),
  vertical: f.optOneOf(Vertical),
  designation: f.optText(160),
  territoryId: f.optId,
  password: f.optText(200),
  active: f.bool,
});

export async function saveUser(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("admin");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(userSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { id, password, email, ...rest } = parsed.data;
  const data = { ...rest, email: email.trim().toLowerCase() };
  if (password) {
    const problem = passwordProblem(password);
    if (problem) return { ok: false, error: "Check the highlighted fields.", fieldErrors: { password: problem } };
  }
  const clash = await db().user.findFirst({ where: { email: data.email, NOT: id ? { id } : undefined }, select: { id: true } });
  if (clash) return { ok: false, error: "Check the highlighted fields.", fieldErrors: { email: "Another account uses this email" } };

  if (id) {
    if (id === who.user.id && (!data.active || data.role !== "ADMIN")) return fail("You cannot remove your own administrator access.");
    await db().$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { ...data, ...(password ? { passwordHash: await hashPassword(password) } : {}) } });
      // A deactivated account, or one whose password was reset, is signed out everywhere.
      if ((!data.active || password) && id !== who.user.id) await tx.session.deleteMany({ where: { userId: id } });
    });
    await audit({ userId: who.user.id, action: "update", entity: "User", entityId: id, summary: `Edited user ${data.name}${password ? " (password reset)" : ""}${data.active ? "" : " (deactivated)"}` });
    return done();
  }
  if (!password) return { ok: false, error: "Check the highlighted fields.", fieldErrors: { password: "Set an initial password" } };
  const created = await db().user.create({ data: { ...data, passwordHash: await hashPassword(password) } });
  await audit({ userId: who.user.id, action: "create", entity: "User", entityId: created.id, summary: `Created user ${created.name} (${created.role})` });
  return done();
}

/** One month's targets, posted as `t.<METRIC>` and `t.REVENUE.<VERTICAL>` fields. Empty clears. */
export async function saveTargets(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("targets.write");
  if ("fail" in who) return who.fail;
  const month = parseMonthKey(String(formData.get("month") ?? ""));
  if (!month) return fail("Choose a month.");
  const fieldErrors: Record<string, string> = {};
  const writes: { metric: TargetMetric; vertical: Vertical | null; value: number | null }[] = [];

  for (const [key, raw] of formData.entries()) {
    if (!key.startsWith("t.")) continue;
    const [, metric, vertical] = key.split(".");
    if (!(metric in TargetMetric) || (vertical && !(vertical in Vertical))) continue;
    const text = String(raw).trim();
    const value = text === "" ? null : Number(text);
    if (value !== null && (!Number.isInteger(value) || value < 0 || value > 2_000_000_000)) {
      fieldErrors[key] = "Whole number, zero or more";
      continue;
    }
    writes.push({ metric: metric as TargetMetric, vertical: (vertical as Vertical) ?? null, value });
  }
  if (Object.keys(fieldErrors).length) return { ok: false, error: "Check the highlighted fields.", fieldErrors };

  await db().$transaction(async (tx) => {
    for (const w of writes) {
      // The vertical is null for hospital-wide targets, which a unique index treats as distinct,
      // so the existing row is found explicitly rather than upserted.
      const existing = await tx.target.findFirst({ where: { month, metric: w.metric, vertical: w.vertical } });
      if (w.value === null) {
        if (existing) await tx.target.delete({ where: { id: existing.id } });
      } else if (existing) {
        await tx.target.update({ where: { id: existing.id }, data: { value: w.value } });
      } else {
        await tx.target.create({ data: { month, metric: w.metric, vertical: w.vertical, value: w.value } });
      }
    }
  });
  await audit({ userId: who.user.id, action: "update", entity: "Target", summary: `Set targets for ${String(formData.get("month"))}` });
  return done();
}

const positive = (max: number) => z.coerce.number({ error: "Enter a number" }).int("Whole numbers only").min(1, "At least 1").max(max, `At most ${max}`);
const lines = (value: unknown) =>
  String(value ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

const settingsSchema = z.object({
  aPlus: positive(500),
  a: positive(500),
  b: positive(500),
  c: positive(500),
  classWindowMonths: positive(12),
  agreementAlertDays: positive(365),
  responseHours: positive(240),
  responseHoursInternational: positive(240),
  visitMonthlyTarget: positive(1000),
  campaignStreams: z.preprocess(lines, z.array(z.string().max(120)).min(1, "List at least one").max(40)),
  budgetHeads: z.preprocess(lines, z.array(z.string().max(120)).min(1, "List at least one").max(60)),
});

export async function saveSettings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("admin");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(settingsSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { aPlus, a, b, c, campaignStreams, budgetHeads, ...numbers } = parsed.data;
  if (!(aPlus > a && a > b && b > c)) return { ok: false, error: "Each class must need more referrals than the one below it.", fieldErrors: { aPlus: "Must be the highest" } };

  await Promise.all([
    saveSetting("classThresholds", { aPlus, a, b, c }),
    saveSetting("campaignStreams", [...new Set(campaignStreams)]),
    saveSetting("budgetHeads", [...new Set(budgetHeads)]),
    saveSetting("classWindowMonths", numbers.classWindowMonths),
    saveSetting("agreementAlertDays", numbers.agreementAlertDays),
    saveSetting("responseHours", numbers.responseHours),
    saveSetting("responseHoursInternational", numbers.responseHoursInternational),
    saveSetting("visitMonthlyTarget", numbers.visitMonthlyTarget),
  ]);
  await audit({ userId: who.user.id, action: "update", entity: "Setting", summary: "Changed CRM settings" });
  return done();
}

/** Issues a key for a system that posts enquiries. The key is shown once; only its hash is kept. */
export async function createApiKey(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("admin");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(z.object({ name: f.text(80) }), formData);
  if ("fail" in parsed) return parsed.fail;
  const key = `lcrm_${randomToken(30)}`;
  const created = await db().apiKey.create({ data: { name: parsed.data.name, prefix: key.slice(0, 10), keyHash: sha256(key), createdById: who.user.id } });
  await audit({ userId: who.user.id, action: "create", entity: "ApiKey", entityId: created.id, summary: `Issued API key "${created.name}"` });
  return done({ reveal: key });
}

export async function revokeApiKey(id: string): Promise<ActionState> {
  const who = await actor("admin");
  if ("fail" in who) return who.fail;
  const key = await db().apiKey.findUnique({ where: { id } });
  if (!key) return fail("That key no longer exists.");
  await db().apiKey.update({ where: { id }, data: { active: false } });
  await audit({ userId: who.user.id, action: "revoke", entity: "ApiKey", entityId: id, summary: `Revoked API key "${key.name}"` });
  return done();
}
