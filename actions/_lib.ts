import "server-only";
import { revalidatePath } from "next/cache";
import { getCurrentUser, type SessionUser } from "@/lib/auth/session";
import { can, type Capability } from "@/lib/auth/rbac";
import type { ActionState } from "@/lib/action-state";

/**
 * Every server action starts here: a server action is a public HTTP endpoint, so the signed-in
 * user and their capability are checked on each call, whatever the page showed.
 */
export async function actor(capability: Capability | null): Promise<{ user: SessionUser } | { fail: ActionState }> {
  const user = await getCurrentUser();
  if (!user) return { fail: { ok: false, error: "Your session has ended. Sign in again." } };
  if (capability && !can(user.role, capability)) return { fail: { ok: false, error: "Your role does not allow this change." } };
  return { user };
}

export function fail(error: string): ActionState {
  return { ok: false, error };
}

/** Success: every page re-reads its data on the next render. */
export function done(extra: { redirectTo?: string; reveal?: string } = {}): ActionState {
  revalidatePath("/", "layout");
  return { ok: true, ...extra };
}
