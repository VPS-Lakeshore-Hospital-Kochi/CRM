import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/auth/password";

/**
 * Sessions for the referrer portal. A different cookie and a different table from staff
 * sessions: a referring doctor's sign-in can never be mistaken for a staff one.
 */
const COOKIE = "lcrm_portal";
const SESSION_HOURS = 24 * 7;

export type PortalDoctor = { id: string; name: string; city: string | null; accountId: string | null; ownerId: string | null };

export async function createPortalSession(contactId: string): Promise<void> {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600_000);
  await db().portalSession.create({ data: { tokenHash: sha256(token), contactId, expiresAt } });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "true",
    path: "/portal",
    expires: expiresAt,
  });
}

export async function destroyPortalSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) await db().portalSession.deleteMany({ where: { tokenHash: sha256(token) } });
  store.delete({ name: COOKIE, path: "/portal" });
}

/** The signed-in referring doctor, or null. Access that has been switched off ends at once. */
export const getPortalDoctor = cache(async (): Promise<PortalDoctor | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const session = await db().portalSession.findUnique({ where: { tokenHash: sha256(token) }, include: { contact: true } });
  if (!session || session.expiresAt < new Date()) return null;
  const c = session.contact;
  if (!c.active || !c.portalEnabled) return null;
  return { id: c.id, name: c.name, city: c.city, accountId: c.accountId, ownerId: c.ownerId };
});

export async function requirePortalDoctor(): Promise<PortalDoctor> {
  const doctor = await getPortalDoctor();
  if (!doctor) redirect("/portal/sign-in");
  return doctor;
}
