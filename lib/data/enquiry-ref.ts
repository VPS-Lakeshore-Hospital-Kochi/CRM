import "server-only";
import { db } from "@/lib/db";
import { istParts } from "@/lib/dates";
import { enquiryRef } from "@/lib/metrics";

/** The next enquiry reference, from the database sequence so concurrent creates never collide. */
export async function nextEnquiryRef(now: Date): Promise<string> {
  const rows = await db().$queryRaw<{ nextval: bigint }[]>`SELECT nextval('enquiry_ref_seq')`;
  const p = istParts(now);
  return enquiryRef(p.year, p.month, Number(rows[0].nextval));
}
