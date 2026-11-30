"use server";

import { randomInt } from "node:crypto";
import { z } from "zod";
import { actor, done, fail } from "@/actions/_lib";
import { audit } from "@/lib/audit";
import { nextEnquiryRef } from "@/lib/data/enquiry-ref";
import { istParts } from "@/lib/dates";
import { db } from "@/lib/db";
import { f, parseForm } from "@/lib/forms";
import { CampaignStatus, EventStatus, EventType } from "@/lib/generated/prisma/enums";
import { normaliseMobile } from "@/lib/metrics";
import type { ActionState } from "@/lib/action-state";

const campaignSchema = z.object({
  id: f.optId,
  name: f.text(200),
  stream: f.text(120),
  budgetHead: f.text(120),
  specialtyId: f.optId,
  channel: f.optText(160),
  status: f.oneOf(CampaignStatus),
  goLiveDate: f.date,
  endDate: f.optDate,
  prepStartDate: f.optDate,
  executionDetail: f.optText(),
  kpiTarget: f.optText(400),
  targetEnquiries: f.optInt,
  targetWalkIns: f.optInt,
  budget: f.int,
  actualSpend: f.int,
  ownerId: f.optId,
  resultNote: f.optText(),
});

/** A short code for landing pages and forms: C + year-month of go-live + three letters. */
async function newCampaignCode(goLive: Date): Promise<string> {
  const p = istParts(goLive);
  const prefix = `C${String(p.year % 100).padStart(2, "0")}${String(p.month + 1).padStart(2, "0")}`;
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = `${prefix}-${Array.from({ length: 3 }, () => letters[randomInt(letters.length)]).join("")}`;
    if (!(await db().campaign.findUnique({ where: { code }, select: { id: true } }))) return code;
  }
  throw new Error("Could not allocate a campaign code");
}

export async function saveCampaign(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("campaigns.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(campaignSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { id, ...data } = parsed.data;
  if (data.endDate && data.endDate < data.goLiveDate) return { ok: false, error: "Check the highlighted fields.", fieldErrors: { endDate: "Cannot be before the go-live date" } };

  if (id) {
    await db().campaign.update({ where: { id }, data });
    await audit({ userId: who.user.id, action: "update", entity: "Campaign", entityId: id, summary: `Edited campaign ${data.name}` });
    return done();
  }
  const created = await db().campaign.create({ data: { ...data, code: await newCampaignCode(data.goLiveDate), ownerId: data.ownerId ?? who.user.id } });
  await audit({ userId: who.user.id, action: "create", entity: "Campaign", entityId: created.id, summary: `New campaign ${created.name} (${created.code})` });
  return done({ redirectTo: `/campaigns/${created.id}` });
}

const eventSchema = z.object({
  id: f.optId,
  name: f.text(200),
  type: f.oneOf(EventType),
  status: f.oneOf(EventStatus),
  date: f.date,
  venue: f.optText(200),
  city: f.optText(120),
  territoryId: f.optId,
  specialtyId: f.optId,
  campaignId: f.optId,
  accountId: f.optId,
  ownerId: f.optId,
  expectedAttendees: f.optInt,
  attendeeCount: f.optInt,
  screenedCount: f.optInt,
  budget: f.optInt,
  actualSpend: f.optInt,
  notes: f.optText(),
});

export async function saveEvent(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("events.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(eventSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { id, ...data } = parsed.data;
  if (id) {
    await db().event.update({ where: { id }, data });
    await audit({ userId: who.user.id, action: "update", entity: "Event", entityId: id, summary: `Edited event ${data.name}` });
    return done();
  }
  const created = await db().event.create({ data: { ...data, ownerId: data.ownerId ?? who.user.id } });
  await audit({ userId: who.user.id, action: "create", entity: "Event", entityId: created.id, summary: `New event ${created.name}` });
  return done({ redirectTo: `/events/${created.id}` });
}

const attendeeSchema = z.object({
  eventId: f.id,
  contactId: f.optId,
  name: f.optText(160),
  mobile: f.optText(30),
  notes: f.optText(500),
  raiseEnquiry: f.bool,
});

/** Records who came: a referring doctor from the list, or a member of the public by name. */
export async function addAttendee(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("events.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(attendeeSchema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { eventId, contactId, name, notes, raiseEnquiry } = parsed.data;
  const mobile = normaliseMobile(parsed.data.mobile);
  if (!contactId && !name) return { ok: false, error: "Choose a doctor, or enter the person's name.", fieldErrors: { name: "Needed when no doctor is chosen" } };
  if (raiseEnquiry && !contactId && !mobile) return { ok: false, error: "Check the highlighted fields.", fieldErrors: { mobile: "Needed to call them back" } };
  const event = await db().event.findUnique({ where: { id: eventId } });
  if (!event) return fail("That event no longer exists.");
  if (contactId && (await db().eventAttendee.findFirst({ where: { eventId, contactId }, select: { id: true } }))) {
    return { ok: false, error: "Check the highlighted fields.", fieldErrors: { contactId: "Already on the list" } };
  }

  const attendee = await db().eventAttendee.create({ data: { eventId, contactId, name: contactId ? null : name, mobile: contactId ? null : mobile, notes } });
  if (raiseEnquiry && !contactId) await enquiryForAttendee(attendee.id, who.user.id);
  return done();
}

/** Turns someone met at a camp or talk into an enquiry, attributed to the event and its campaign. */
async function enquiryForAttendee(attendeeId: string, userId: string): Promise<string | null> {
  const attendee = await db().eventAttendee.findUnique({ where: { id: attendeeId }, include: { event: true } });
  if (!attendee || attendee.enquiryId || !attendee.name) return null;
  const { event } = attendee;
  const now = new Date();
  const enquiry = await db().enquiry.create({
    data: {
      ref: await nextEnquiryRef(now),
      name: attendee.name,
      mobile: attendee.mobile,
      city: event.city,
      vertical: "COMMUNITY",
      source: event.type === "MEDICAL_CAMP" ? "CAMP" : "EVENT",
      eventId: event.id,
      campaignId: event.campaignId,
      accountId: event.accountId,
      specialtyId: event.specialtyId,
      interest: attendee.notes ?? `Met at ${event.name}`,
      ownerId: userId,
    },
  });
  await db().eventAttendee.update({ where: { id: attendeeId }, data: { enquiryId: enquiry.id } });
  return enquiry.id;
}

export async function raiseAttendeeEnquiry(attendeeId: string): Promise<ActionState> {
  const who = await actor("events.write");
  if ("fail" in who) return who.fail;
  const attendee = await db().eventAttendee.findUnique({ where: { id: attendeeId }, select: { mobile: true } });
  if (!attendee?.mobile) return fail("Add a mobile number first, so the person can be called.");
  const id = await enquiryForAttendee(attendeeId, who.user.id);
  if (!id) return fail("An enquiry already exists for this person.");
  return done();
}

export async function removeAttendee(attendeeId: string): Promise<ActionState> {
  const who = await actor("events.write");
  if ("fail" in who) return who.fail;
  await db().eventAttendee.deleteMany({ where: { id: attendeeId } });
  return done();
}
