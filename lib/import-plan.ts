/**
 * Works out what a CSV import would do, without touching the database: which rows are good,
 * which are already in the CRM, and which cannot be read and why. Pure, so the same plan is
 * shown to the person as a check and then carried out.
 */
import { ACCOUNT_STATUS_LABEL, ACCOUNT_TYPE_LABEL, ACCOUNT_TYPE_VERTICAL } from "@/lib/labels";
import { normaliseMobile } from "@/lib/metrics";

export type ImportKind = "doctors" | "accounts";

export type ImportRefs = {
  specialties: { id: string; name: string }[];
  territories: { id: string; name: string }[];
  users: { id: string; email: string }[];
  accounts: { id: string; name: string }[];
  /** Keys of records already in the CRM: see `doctorKeys` and `accountKey`. */
  existing: Set<string>;
};

export type DoctorRow = {
  name: string;
  qualification: string | null;
  specialtyId: string | null;
  accountId: string | null;
  city: string | null;
  territoryId: string | null;
  mobile: string | null;
  email: string | null;
  registrationNo: string | null;
  ownerId: string | null;
};

export type AccountRow = {
  name: string;
  type: string;
  vertical: string;
  status: string;
  city: string | null;
  country: string;
  territoryId: string | null;
  phone: string | null;
  email: string | null;
  employeeCount: number | null;
  ownerId: string | null;
};

export type ImportPlan<T> = {
  /** Data rows in the file, not counting the header. */
  total: number;
  rows: { line: number; data: T }[];
  skipped: { line: number; reason: string }[];
  errors: { line: number; message: string }[];
  /** Things worth knowing that do not stop a row being imported. */
  warnings: { line: number; message: string }[];
};

export const IMPORT_COLUMNS: Record<ImportKind, { header: string; aliases: string[]; required?: boolean; note: string }[]> = {
  doctors: [
    { header: "Name", aliases: ["doctor", "doctor name"], required: true, note: "“Dr.” is added if missing" },
    { header: "Qualification", aliases: ["degree"], note: "" },
    { header: "Speciality", aliases: ["specialty", "department"], note: "Must match a speciality in the CRM" },
    { header: "Clinic", aliases: ["hospital", "practises at", "practices at", "organisation", "organization"], note: "Linked when an account of that name exists" },
    { header: "Town", aliases: ["city", "place", "location"], note: "" },
    { header: "Territory", aliases: ["hq", "zone", "area"], note: "Must match a territory in the CRM" },
    { header: "Mobile", aliases: ["phone", "contact no", "contact no.", "contact number", "mobile no"], note: "" },
    { header: "Email", aliases: ["email id", "e-mail"], note: "" },
    { header: "Registration no", aliases: ["registration", "council registration no", "reg no"], note: "" },
    { header: "Owner", aliases: ["owner email", "executive", "relationship owner"], note: "A CRM user's email; the importer if left empty" },
  ],
  accounts: [
    { header: "Name", aliases: ["account", "account name", "company", "client"], required: true, note: "" },
    { header: "Type", aliases: ["category"], required: true, note: Object.values(ACCOUNT_TYPE_LABEL).join(", ") },
    { header: "Town", aliases: ["city", "place", "location"], note: "" },
    { header: "Country", aliases: [], note: "India if left empty" },
    { header: "Territory", aliases: ["zone", "area"], note: "Must match a territory in the CRM" },
    { header: "Phone", aliases: ["mobile", "contact no", "contact number"], note: "" },
    { header: "Email", aliases: ["email id", "e-mail"], note: "" },
    { header: "Employees", aliases: ["employee count", "headcount", "strength"], note: "A whole number" },
    { header: "Status", aliases: [], note: "Prospect, Active, Dormant or Inactive; Prospect if left empty" },
    { header: "Owner", aliases: ["owner email", "relationship owner"], note: "A CRM user's email; the importer if left empty" },
  ],
};

export const MAX_IMPORT_ROWS = 2000;

const fold = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

/** A leading "Dr", "Dr." or "Dr.Name" — but not a name that merely starts with those letters. */
const TITLE = /^dr(\.\s*|\s+)/i;

export const accountKey = (name: string) => `a:${fold(name)}`;
/** A doctor is the same doctor if the mobile matches, or the name and town both do. */
export const doctorKeys = (d: { name: string; mobile: string | null; city: string | null }) => [
  ...(d.mobile ? [`m:${d.mobile}`] : []),
  `n:${fold(d.name).replace(TITLE, "")}|${fold(d.city ?? "")}`,
];

function readHeader(kind: ImportKind, header: string[]): { index: Map<string, number>; unknown: string[]; missing: string[] } {
  const index = new Map<string, number>();
  const unknown: string[] = [];
  header.forEach((cell, i) => {
    const name = fold(cell);
    const column = IMPORT_COLUMNS[kind].find((c) => fold(c.header) === name || c.aliases.includes(name));
    if (column && !index.has(column.header)) index.set(column.header, i);
    else if (name) unknown.push(cell);
  });
  const missing = IMPORT_COLUMNS[kind].filter((c) => c.required && !index.has(c.header)).map((c) => c.header);
  return { index, unknown, missing };
}

const emailOk = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/** Builds the plan for a parsed CSV table whose first row is the header. */
export function planImport(kind: "doctors", table: string[][], refs: ImportRefs): ImportPlan<DoctorRow>;
export function planImport(kind: "accounts", table: string[][], refs: ImportRefs): ImportPlan<AccountRow>;
export function planImport(kind: ImportKind, table: string[][], refs: ImportRefs): ImportPlan<DoctorRow> | ImportPlan<AccountRow> {
  const plan: ImportPlan<DoctorRow | AccountRow> = { total: Math.max(0, table.length - 1), rows: [], skipped: [], errors: [], warnings: [] };
  if (table.length === 0) {
    plan.errors.push({ line: 1, message: "The file is empty." });
    return plan as ImportPlan<DoctorRow>;
  }
  const { index, unknown, missing } = readHeader(kind, table[0]);
  if (missing.length) {
    plan.errors.push({ line: 1, message: `The header row has no ${missing.join(" or ")} column. The first row must name the columns.` });
    return plan as ImportPlan<DoctorRow>;
  }
  if (unknown.length) plan.warnings.push({ line: 1, message: `Columns ignored: ${unknown.join(", ")}.` });
  if (plan.total > MAX_IMPORT_ROWS) {
    plan.errors.push({ line: 1, message: `The file has ${plan.total} rows; import at most ${MAX_IMPORT_ROWS} at a time.` });
    return plan as ImportPlan<DoctorRow>;
  }

  const specialty = new Map(refs.specialties.map((s) => [fold(s.name), s.id]));
  const territory = new Map(refs.territories.map((t) => [fold(t.name), t.id]));
  const user = new Map(refs.users.map((u) => [fold(u.email), u.id]));
  const account = new Map(refs.accounts.map((a) => [fold(a.name), a.id]));
  const typeByLabel = new Map(Object.entries(ACCOUNT_TYPE_LABEL).flatMap(([code, label]) => [[fold(label), code], [fold(code), code], [fold(code.replace(/_/g, " ")), code]]));
  const statusByLabel = new Map(Object.entries(ACCOUNT_STATUS_LABEL).flatMap(([code, label]) => [[fold(label), code], [fold(code), code]]));
  const seen = new Set(refs.existing);
  const inFile = new Set<string>();

  for (let r = 1; r < table.length; r++) {
    const line = r + 1;
    const get = (header: string) => {
      const i = index.get(header);
      return i == null ? "" : (table[r][i] ?? "").trim();
    };
    const problems: string[] = [];
    const lookup = (header: string, map: Map<string, string>, what: string): string | null => {
      const value = get(header);
      if (!value) return null;
      const id = map.get(fold(value));
      if (!id) problems.push(`${what} “${value}” is not in the CRM`);
      return id ?? null;
    };
    const name = get("Name");
    if (!name) problems.push("Name is empty");
    const email = get("Email");
    if (email && !emailOk(email)) problems.push(`Email “${email}” is not valid`);
    const territoryId = lookup("Territory", territory, "Territory");
    const ownerId = lookup("Owner", user, "Owner");

    if (kind === "doctors") {
      const specialtyId = lookup("Speciality", specialty, "Speciality");
      const clinic = get("Clinic");
      const accountId = clinic ? (account.get(fold(clinic)) ?? null) : null;
      const mobileText = get("Mobile");
      const mobile = normaliseMobile(mobileText);
      if (mobileText && (!mobile || mobile.replace(/\D/g, "").length < 8)) problems.push(`Mobile “${mobileText}” is not a phone number`);
      if (problems.length) {
        plan.errors.push({ line, message: problems.join("; ") });
        continue;
      }
      const data: DoctorRow = {
        name: TITLE.test(name) ? name.replace(TITLE, "Dr. ") : `Dr. ${name}`,
        qualification: get("Qualification") || null,
        specialtyId,
        accountId,
        city: get("Town") || null,
        territoryId,
        mobile,
        email: email || null,
        registrationNo: get("Registration no") || null,
        ownerId,
      };
      const keys = doctorKeys(data);
      if (keys.some((k) => inFile.has(k))) plan.skipped.push({ line, reason: `${data.name} appears earlier in this file` });
      else if (keys.some((k) => seen.has(k))) plan.skipped.push({ line, reason: `${data.name} is already in the CRM` });
      else {
        keys.forEach((k) => inFile.add(k));
        plan.rows.push({ line, data });
        if (clinic && !accountId) plan.warnings.push({ line, message: `No account named “${clinic}”; ${data.name} will be added without one` });
      }
      continue;
    }

    const typeText = get("Type");
    const type = typeByLabel.get(fold(typeText));
    if (!typeText) problems.push("Type is empty");
    else if (!type) problems.push(`Type “${typeText}” is not one of the account types`);
    const statusText = get("Status");
    const status = statusText ? statusByLabel.get(fold(statusText)) : "PROSPECT";
    if (!status) problems.push(`Status “${statusText}” is not Prospect, Active, Dormant or Inactive`);
    const employeesText = get("Employees").replace(/,/g, "");
    const employeeCount = employeesText ? Number(employeesText) : null;
    if (employeeCount != null && (!Number.isInteger(employeeCount) || employeeCount < 0)) problems.push(`Employees “${get("Employees")}” is not a whole number`);
    if (problems.length || !type || !status) {
      plan.errors.push({ line, message: problems.join("; ") });
      continue;
    }
    const key = accountKey(name);
    if (inFile.has(key)) plan.skipped.push({ line, reason: `${name} appears earlier in this file` });
    else if (seen.has(key)) plan.skipped.push({ line, reason: `${name} is already in the CRM` });
    else {
      inFile.add(key);
      plan.rows.push({
        line,
        data: { name, type, vertical: ACCOUNT_TYPE_VERTICAL[type], status, city: get("Town") || null, country: get("Country") || "India", territoryId, phone: get("Phone") || null, email: email || null, employeeCount, ownerId },
      });
    }
  }
  return plan as ImportPlan<DoctorRow>;
}
