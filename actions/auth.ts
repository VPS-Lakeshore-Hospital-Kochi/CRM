"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import type { ActionState } from "@/lib/action-state";

/** Failed attempts per email, in memory: slows guessing without locking a real user out for long. */
const attempts = new Map<string, { count: number; until: number }>();
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 10 * 60_000;

export async function signIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { ok: false, error: "Enter your email and password." };

  const now = Date.now();
  const record = attempts.get(email);
  if (record && record.until > now && record.count >= MAX_ATTEMPTS) {
    return { ok: false, error: "Too many attempts. Try again in a few minutes." };
  }

  const user = await db().user.findUnique({ where: { email } });
  const valid = user?.active ? await verifyPassword(password, user.passwordHash) : false;
  if (!user || !valid) {
    const count = record && record.until > now ? record.count + 1 : 1;
    attempts.set(email, { count, until: now + WINDOW_MS });
    // One message for every failure, so the form does not reveal which emails have accounts.
    return { ok: false, error: "That email and password do not match an active account." };
  }

  attempts.delete(email);
  // Sessions that have run out are of no use to anyone; clear this person's as they sign in.
  await db().session.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } });
  await createSession(user.id);
  await db().user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit({ userId: user.id, action: "sign-in", entity: "User", entityId: user.id, summary: `${user.name} signed in` });
  redirect("/");
}

export async function signOut(): Promise<void> {
  await destroySession();
  redirect("/login");
}
