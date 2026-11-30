"use server";

import { z } from "zod";
import { actor, done, fail } from "@/actions/_lib";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { f, parseForm } from "@/lib/forms";
import { AgreementStatus, AgreementType, OpportunityStage, OpportunityType } from "@/lib/generated/prisma/enums";
import { OPP_STAGE_LABEL } from "@/lib/labels";
import type { ActionState } from "@/lib/action-state";

const oppSchema = z.object({
  id: f.optId,
  name: f.text(200),
  accountId: f.id,
  type: f.oneOf(OpportunityType),
  expectedValue: f.optInt,
  expectedClose: f.optDate,
  ownerId: f.optId,
  notes: f.optText(),
});

export async function saveOpportunity(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("tieups.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(oppSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { id, ...data } = parsed.data;
  if (id) {
    await db().opportunity.update({ where: { id }, data });
    await audit({ userId: who.user.id, action: "update", entity: "Opportunity", entityId: id, summary: `Edited tie-up ${data.name}` });
    return done();
  }
  const created = await db().opportunity.create({ data: { ...data, ownerId: data.ownerId ?? who.user.id } });
  await audit({ userId: who.user.id, action: "create", entity: "Opportunity", entityId: created.id, summary: `New tie-up ${created.name}` });
  return done({ redirectTo: `/tieups/${created.id}` });
}

/** Moves a tie-up along the SOP's stages, or marks it won. Losing one needs a reason. */
export async function setOpportunityStage(id: string, stage: string): Promise<ActionState> {
  const who = await actor("tieups.write");
  if ("fail" in who) return who.fail;
  if (!(stage in OpportunityStage) || stage === "LOST") return fail("That is not a stage a tie-up can be moved to here.");
  const next = stage as Exclude<OpportunityStage, "LOST">;
  const opp = await db().opportunity.findUnique({ where: { id } });
  if (!opp) return fail("That tie-up no longer exists.");
  if (opp.stage === next) return done();
  const now = new Date();

  await db().$transaction(async (tx) => {
    await tx.opportunity.update({ where: { id }, data: { stage: next, lostReason: null, closedAt: next === "WON" ? now : null } });
    // A won tie-up makes a prospect a client.
    if (next === "WON") await tx.account.updateMany({ where: { id: opp.accountId, status: "PROSPECT" }, data: { status: "ACTIVE" } });
  });
  await audit({ userId: who.user.id, action: "stage", entity: "Opportunity", entityId: id, summary: `${opp.name}: ${OPP_STAGE_LABEL[opp.stage]} → ${OPP_STAGE_LABEL[next]}` });
  return done();
}

const lostSchema = z.object({ id: f.id, lostReason: f.text(300) });

export async function markOpportunityLost(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("tieups.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(lostSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const opp = await db().opportunity.findUnique({ where: { id: parsed.data.id } });
  if (!opp) return fail("That tie-up no longer exists.");
  await db().opportunity.update({ where: { id: opp.id }, data: { stage: "LOST", lostReason: parsed.data.lostReason, closedAt: new Date() } });
  await audit({ userId: who.user.id, action: "stage", entity: "Opportunity", entityId: opp.id, summary: `${opp.name}: marked lost` });
  return done();
}

const agreementSchema = z.object({
  id: f.optId,
  /** When set, the new agreement renews this one. */
  renewsId: f.optId,
  title: f.text(200),
  accountId: f.id,
  opportunityId: f.optId,
  type: f.oneOf(AgreementType),
  status: f.optOneOf(AgreementStatus),
  startDate: f.date,
  endDate: f.date,
  terms: f.optText(),
  documentRef: f.optText(200),
  ownerId: f.optId,
});

/** Creates or edits an agreement. With `renewsId`, also marks the earlier agreement as renewed. */
export async function saveAgreement(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("agreements.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(agreementSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { id, renewsId, status, ...data } = parsed.data;
  if (data.endDate <= data.startDate) return { ok: false, error: "Check the highlighted fields.", fieldErrors: { endDate: "Must be after the start date" } };

  if (id) {
    await db().agreement.update({ where: { id }, data: { ...data, ...(status ? { status } : {}) } });
    await audit({ userId: who.user.id, action: "update", entity: "Agreement", entityId: id, summary: `Edited agreement ${data.title}` });
    return done();
  }
  if (renewsId) {
    const previous = await db().agreement.findUnique({ where: { id: renewsId } });
    if (!previous) return fail("The agreement being renewed no longer exists.");
    if (previous.renewedById) return fail("That agreement has already been renewed.");
  }
  const created = await db().$transaction(async (tx) => {
    const agreement = await tx.agreement.create({ data: { ...data, status: status ?? "ACTIVE", ownerId: data.ownerId ?? who.user.id } });
    if (renewsId) await tx.agreement.update({ where: { id: renewsId }, data: { renewedById: agreement.id } });
    await tx.account.updateMany({ where: { id: data.accountId, status: { in: ["PROSPECT", "DORMANT"] } }, data: { status: "ACTIVE" } });
    return agreement;
  });
  await audit({ userId: who.user.id, action: renewsId ? "renew" : "create", entity: "Agreement", entityId: created.id, summary: `${renewsId ? "Renewed" : "New"} agreement ${created.title}` });
  return done();
}

export async function terminateAgreement(id: string): Promise<ActionState> {
  const who = await actor("agreements.write");
  if ("fail" in who) return who.fail;
  const agreement = await db().agreement.findUnique({ where: { id } });
  if (!agreement) return fail("That agreement no longer exists.");
  await db().agreement.update({ where: { id }, data: { status: "TERMINATED" } });
  await audit({ userId: who.user.id, action: "terminate", entity: "Agreement", entityId: id, summary: `Terminated agreement ${agreement.title}` });
  return done();
}
