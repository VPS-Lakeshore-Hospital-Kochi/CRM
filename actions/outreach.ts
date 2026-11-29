"use server";

import { z } from "zod";
import { actor, done, fail } from "@/actions/_lib";
import { audit } from "@/lib/audit";
import { pickFilters } from "@/lib/data/outreach";
import { db } from "@/lib/db";
import { f, parseForm } from "@/lib/forms";
import type { ActionState } from "@/lib/action-state";

const schema = z.object({ name: f.text(120), purpose: f.optText(400), filters: z.string().max(2000) });

/** Saves the current filters as a named list. The people are worked out afresh whenever it is opened. */
export async function saveSegment(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor("campaigns.write");
  if ("fail" in who) return who.fail;
  const parsed = parseForm(schema, formData);
  if ("fail" in parsed) return parsed.fail;
  let raw: unknown;
  try {
    raw = JSON.parse(parsed.data.filters);
  } catch {
    return fail("Those filters could not be read. Set them again and save.");
  }
  const filters = pickFilters((raw ?? {}) as Record<string, unknown>);
  const created = await db().segment.create({ data: { name: parsed.data.name, purpose: parsed.data.purpose, filters, ownerId: who.user.id } });
  await audit({ userId: who.user.id, action: "create", entity: "Segment", entityId: created.id, summary: `Saved outreach list "${created.name}"` });
  return done();
}

export async function deleteSegment(id: string): Promise<ActionState> {
  const who = await actor("campaigns.write");
  if ("fail" in who) return who.fail;
  const segment = await db().segment.findUnique({ where: { id } });
  if (!segment) return fail("That list no longer exists.");
  await db().segment.delete({ where: { id } });
  await audit({ userId: who.user.id, action: "delete", entity: "Segment", entityId: id, summary: `Deleted outreach list "${segment.name}"` });
  return done();
}
