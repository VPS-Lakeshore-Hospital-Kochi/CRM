import { z } from "zod";
import { parseDateInput } from "@/lib/dates";
import type { ActionState } from "@/lib/action-state";

const emptyToNull = (value: unknown) => (value == null || (typeof value === "string" && value.trim() === "") ? null : value);

/** Field parsers for form posts, where every value arrives as a string and "empty" means "none". */
export const f = {
  text: (max = 200) => z.string({ error: "Required" }).trim().min(1, "Required").max(max, `Keep this under ${max} characters`),
  optText: (max = 4000) => z.preprocess(emptyToNull, z.string().trim().max(max, `Keep this under ${max} characters`).nullable()),
  id: z.string({ error: "Required" }).min(1, "Required").max(64),
  optId: z.preprocess(emptyToNull, z.string().max(64).nullable()),
  int: z.preprocess(emptyToNull, z.coerce.number({ error: "Enter a number" }).int("Whole numbers only").min(0, "Cannot be negative").max(2_000_000_000, "Too large")),
  optInt: z.preprocess(emptyToNull, z.coerce.number({ error: "Enter a number" }).int("Whole numbers only").min(0, "Cannot be negative").max(2_000_000_000, "Too large").nullable()),
  date: z.preprocess((v) => parseDateInput(typeof v === "string" ? v : null) ?? undefined, z.date({ error: "Enter a date" })),
  optDate: z.preprocess((v) => parseDateInput(typeof v === "string" ? v : null), z.date().nullable()),
  bool: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
  optEmail: z.preprocess(emptyToNull, z.email("Enter a valid email").max(200).nullable()),
  oneOf: <T extends Record<string, string>>(values: T) => z.enum(values, { error: "Choose one" }),
  optOneOf: <T extends Record<string, string>>(values: T) => z.preprocess(emptyToNull, z.enum(values).nullable()),
};

/** Validates a form post. Returns the parsed data, or the state to hand back to the form. */
export function parseForm<S extends z.ZodType>(schema: S, formData: FormData): { data: z.output<S> } | { fail: ActionState } {
  const result = schema.safeParse(Object.fromEntries(formData.entries()));
  if (result.success) return { data: result.data };
  const fieldErrors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return { fail: { ok: false, error: "Check the highlighted fields.", fieldErrors } };
}
