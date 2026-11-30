import "server-only";
import { db } from "@/lib/db";

/** Records who changed what. Never throws: a failed audit write must not undo the change itself. */
export async function audit(entry: {
  userId?: string | null;
  actor?: string;
  action: string;
  entity: string;
  entityId?: string | null;
  summary: string;
}): Promise<void> {
  try {
    await db().auditLog.create({
      data: {
        userId: entry.userId ?? null,
        actor: entry.actor ?? null,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        summary: entry.summary.slice(0, 500),
      },
    });
  } catch (error) {
    console.error("audit log write failed", error);
  }
}
