"use server";

import { z } from "zod";
import { WORKS_RECORDS, actor, done, fail } from "@/actions/_lib";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { f, parseForm } from "@/lib/forms";
import { ActivityType } from "@/lib/generated/prisma/enums";
import { timestampsForStage } from "@/lib/metrics";
import type { ActionState } from "@/lib/action-state";

/** The record an activity hangs off. At most one of these is expected, but all are stored. */
const links = {
  contactId: f.optId,
  accountId: f.optId,
  enquiryId: f.optId,
  opportunityId: f.optId,
  patientId: f.optId,
};

const interactionSchema = z.object({
  ...links,
  type: f.oneOf(ActivityType),
  subject: f.text(200),
  notes: f.optText(),
  connected: f.bool,
});

/** Something that already happened: a call, a message, a meeting, a note. */
export async function logInteraction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor(WORKS_RECORDS);
  if ("fail" in who) return who.fail;
  const parsed = parseForm(interactionSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { connected, ...data } = parsed.data;
  const now = new Date();

  await db().$transaction(async (tx) => {
    await tx.activity.create({ data: { ...data, status: "DONE", completedAt: now, ownerId: who.user.id } });
    if (connected && data.enquiryId) {
      const enquiry = await tx.enquiry.findUnique({ where: { id: data.enquiryId } });
      if (enquiry?.stage === "NEW") {
        await tx.enquiry.update({
          where: { id: enquiry.id },
          data: { stage: "CONNECTED", ownerId: enquiry.ownerId ?? who.user.id, ...timestampsForStage("CONNECTED", enquiry, now) },
        });
      }
    }
  });
  return done();
}

const taskSchema = z.object({
  ...links,
  subject: f.text(200),
  notes: f.optText(),
  dueAt: f.date,
  ownerId: f.id,
});

export async function createTask(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor(WORKS_RECORDS);
  if ("fail" in who) return who.fail;
  const parsed = parseForm(taskSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  await db().activity.create({ data: { ...parsed.data, type: "TASK", status: "PLANNED" } });
  return done();
}

const visitSchema = z.object({
  contactId: f.optId,
  accountId: f.optId,
  when: f.date,
  placeWorked: f.optText(120),
  notes: f.optText(),
  followUp: f.optText(200),
  followUpAt: f.optDate,
});

/**
 * A field visit: to a referring doctor, a GP's clinic, an insurer, a corporate — a person, an
 * organisation, or both. A visit dated in the future is a plan; one in the past is done and
 * moves the person's "last met" date. A next step becomes a task.
 */
export async function logVisit(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("network.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(visitSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { contactId, when, placeWorked, notes, followUp, followUpAt } = parsed.data;
  if (!contactId && !parsed.data.accountId) {
    return { ok: false, error: "Choose who was met, or the organisation visited.", fieldErrors: { contactId: "Choose a person or an organisation" } };
  }
  const contact = contactId ? await db().contact.findUnique({ where: { id: contactId } }) : null;
  if (contactId && !contact) return fail("That person no longer exists.");
  const accountId = parsed.data.accountId ?? contact?.accountId ?? null;
  const account = accountId ? await db().account.findUnique({ where: { id: accountId }, select: { name: true, city: true } }) : null;
  const now = new Date();
  const planned = when.getTime() > now.getTime();
  const whom = contact ? contact.name : (account?.name ?? "visit");

  await db().$transaction(async (tx) => {
    await tx.activity.create({
      data: {
        type: "VISIT",
        status: planned ? "PLANNED" : "DONE",
        subject: `Visit – ${whom}`,
        notes,
        placeWorked: placeWorked ?? contact?.city ?? account?.city ?? null,
        dueAt: planned ? when : null,
        completedAt: planned ? null : when,
        ownerId: who.user.id,
        contactId,
        accountId,
      },
    });
    if (contact && !planned && (!contact.lastVisitedAt || contact.lastVisitedAt < when)) {
      await tx.contact.update({ where: { id: contact.id }, data: { lastVisitedAt: when } });
    }
    if (followUp) {
      await tx.activity.create({
        data: { type: "TASK", status: "PLANNED", subject: followUp, dueAt: followUpAt ?? new Date(now.getTime() + 7 * 86_400_000), ownerId: who.user.id, contactId, accountId },
      });
    }
  });
  return done();
}

/** Marks a planned activity done (or cancelled). Only its owner or a manager may. */
export async function closeActivity(id: string, outcome: "DONE" | "CANCELLED"): Promise<ActionState> {
  const who = await actor(WORKS_RECORDS);
  if ("fail" in who) return who.fail;
  const activity = await db().activity.findUnique({ where: { id } });
  if (!activity) return fail("That item no longer exists.");
  const manager = ["ADMIN", "BD_HEAD", "BD_MANAGER", "MARKETING_MANAGER"].includes(who.user.role);
  if (activity.ownerId !== who.user.id && !manager) return fail("Only the owner or a manager can close this.");
  if (activity.status !== "PLANNED") return done();
  const now = new Date();

  await db().$transaction(async (tx) => {
    await tx.activity.update({ where: { id }, data: { status: outcome, completedAt: outcome === "DONE" ? now : null } });
    if (outcome === "DONE" && activity.type === "VISIT" && activity.contactId) {
      await tx.contact.update({ where: { id: activity.contactId }, data: { lastVisitedAt: now } });
    }
  });
  await audit({ userId: who.user.id, action: outcome === "DONE" ? "complete" : "cancel", entity: "Activity", entityId: id, summary: `${outcome === "DONE" ? "Completed" : "Cancelled"}: ${activity.subject}` });
  return done();
}
