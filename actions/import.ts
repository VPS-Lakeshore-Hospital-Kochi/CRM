"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { can } from "@/lib/auth/rbac";
import { getCurrentUser } from "@/lib/auth/session";
import { parseCsv } from "@/lib/csv";
import { db } from "@/lib/db";
import { accountKey, doctorKeys, planImport, type AccountRow, type DoctorRow, type ImportKind, type ImportPlan, type ImportRefs } from "@/lib/import-plan";
import type { AccountStatus, AccountType, Vertical } from "@/lib/generated/prisma/enums";

export type ImportOutcome = {
  ok: boolean;
  error?: string;
  total: number;
  ready: number;
  /** Set once the rows have been written. */
  imported?: number;
  skipped: { line: number; reason: string }[];
  errors: { line: number; message: string }[];
  warnings: { line: number; message: string }[];
};

const MAX_CHARS = 900_000;
const LIST = 60;

async function refsFor(kind: ImportKind): Promise<ImportRefs> {
  const [specialties, territories, users, accounts, doctors] = await Promise.all([
    db().specialty.findMany({ select: { id: true, name: true } }),
    db().territory.findMany({ select: { id: true, name: true } }),
    db().user.findMany({ where: { active: true }, select: { id: true, email: true } }),
    db().account.findMany({ select: { id: true, name: true } }),
    kind === "doctors" ? db().contact.findMany({ where: { type: "DOCTOR" }, select: { name: true, mobile: true, city: true } }) : [],
  ]);
  const existing = new Set(kind === "doctors" ? doctors.flatMap(doctorKeys) : accounts.map((a) => accountKey(a.name)));
  return { specialties, territories, users, accounts, existing };
}

type Planned =
  | { fail: string }
  | { userId: string; kind: "doctors"; built: ImportPlan<DoctorRow> }
  | { userId: string; kind: "accounts"; built: ImportPlan<AccountRow> };

/** The plan is always rebuilt on the server from the file itself: nothing the browser says about it is trusted. */
async function plan(kind: string, text: string): Promise<Planned> {
  const user = await getCurrentUser();
  if (!user) return { fail: "Your session has ended. Sign in again." };
  if (!can(user.role, "admin")) return { fail: "Only an administrator can import." };
  if (kind !== "doctors" && kind !== "accounts") return { fail: "Choose what the file holds." };
  if (!text.trim()) return { fail: "Choose a file, or paste its contents." };
  if (text.length > MAX_CHARS) return { fail: "That file is too large. Split it into files of 2,000 rows or fewer." };
  const refs = await refsFor(kind);
  const table = parseCsv(text);
  return kind === "doctors" ? { userId: user.id, kind, built: planImport("doctors", table, refs) } : { userId: user.id, kind, built: planImport("accounts", table, refs) };
}

function outcome(built: ImportPlan<unknown>, extra: Partial<ImportOutcome> = {}): ImportOutcome {
  return { ok: true, total: built.total, ready: built.rows.length, skipped: built.skipped.slice(0, LIST), errors: built.errors.slice(0, LIST), warnings: built.warnings.slice(0, LIST), ...extra };
}

const failed = (error: string): ImportOutcome => ({ ok: false, error, total: 0, ready: 0, skipped: [], errors: [], warnings: [] });

/** Reads the file and reports what importing it would do. Writes nothing. */
export async function checkImport(kind: string, text: string): Promise<ImportOutcome> {
  const result = await plan(kind, text);
  if ("fail" in result) return failed(result.fail);
  return outcome(result.built);
}

/** Imports the rows that passed the check. Rows with problems, and records already present, are left out. */
export async function runImport(kind: string, text: string): Promise<ImportOutcome> {
  const result = await plan(kind, text);
  if ("fail" in result) return failed(result.fail);
  const { userId, built } = result;
  if (built.rows.length === 0) return outcome(built, { ok: false, error: "There is nothing to import in this file." });

  let imported: number;
  if (result.kind === "doctors") {
    const created = await db().contact.createMany({ data: result.built.rows.map(({ data }) => ({ ...data, type: "DOCTOR" as const, ownerId: data.ownerId ?? userId })) });
    imported = created.count;
  } else {
    const created = await db().account.createMany({
      data: result.built.rows.map(({ data }) => ({ ...data, type: data.type as AccountType, vertical: data.vertical as Vertical, status: data.status as AccountStatus, ownerId: data.ownerId ?? userId })),
    });
    imported = created.count;
  }
  await audit({ userId, action: "import", entity: result.kind === "doctors" ? "Contact" : "Account", summary: `Imported ${imported} ${result.kind} from a file (${built.skipped.length} already present, ${built.errors.length} with problems)` });
  revalidatePath("/", "layout");
  return outcome(built, { imported });
}
