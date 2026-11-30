"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { actor, done } from "@/actions/_lib";
import { audit } from "@/lib/audit";
import { hashPassword, passwordProblem, sha256, verifyPassword } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { parseForm } from "@/lib/forms";
import type { ActionState } from "@/lib/action-state";

const schema = z.object({ current: z.string().min(1, "Required"), next: z.string().min(1, "Required"), again: z.string().min(1, "Required") });

/** Changes the signed-in person's own password, and signs them out everywhere else. */
export async function changeOwnPassword(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const who = await actor(null);
  if ("fail" in who) return who.fail;
  const parsed = parseForm(schema, formData);
  if ("fail" in parsed) return parsed.fail;
  const { current, next, again } = parsed.data;
  const invalid = (field: string, message: string): ActionState => ({ ok: false, error: "Check the highlighted fields.", fieldErrors: { [field]: message } });

  const problem = passwordProblem(next);
  if (problem) return invalid("next", problem);
  if (next !== again) return invalid("again", "Does not match the new password");
  if (next === current) return invalid("next", "Choose a password you have not just used");
  const user = await db().user.findUnique({ where: { id: who.user.id } });
  if (!user || !(await verifyPassword(current, user.passwordHash))) return invalid("current", "That is not your current password");

  const token = (await cookies()).get("lcrm_session")?.value;
  await db().$transaction([
    db().user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next) } }),
    // Every other session ends; this one carries on.
    db().session.deleteMany({ where: { userId: user.id, NOT: token ? { tokenHash: sha256(token) } : undefined } }),
  ]);
  await audit({ userId: user.id, action: "password", entity: "User", entityId: user.id, summary: `${user.name} changed their password` });
  return done();
}
