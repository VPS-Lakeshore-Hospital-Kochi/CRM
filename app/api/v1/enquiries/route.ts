import { z } from "zod";
import { audit } from "@/lib/audit";
import { sha256 } from "@/lib/auth/password";
import { nextEnquiryRef } from "@/lib/data/enquiry-ref";
import { DAY_MS } from "@/lib/dates";
import { db } from "@/lib/db";
import { EnquirySource } from "@/lib/generated/prisma/enums";
import { normaliseMobile } from "@/lib/metrics";

/**
 * Enquiry intake for other systems: the website's forms, the WhatsApp bot, the call centre.
 *
 *   POST /api/v1/enquiries
 *   Authorization: Bearer <API key from Administration → API keys>
 *
 * Replies 201 with the new enquiry's reference, or 200 with the existing one when the same
 * mobile number was already posted in the last day and has not been answered yet.
 */

const bodySchema = z.object({
  name: z.string().trim().min(1).max(160),
  mobile: z.string().trim().max(30).optional(),
  email: z.email().max(200).optional(),
  city: z.string().trim().max(120).optional(),
  country: z.string().trim().max(80).optional(),
  source: z.enum(EnquirySource).optional(),
  interest: z.string().trim().max(200).optional(),
  specialty: z.string().trim().max(120).optional(),
  campaignCode: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(2000).optional(),
});

/** Requests per key in the current minute, in memory. */
const windows = new Map<string, { count: number; resetAt: number }>();
const PER_MINUTE = 120;

const json = (status: number, body: unknown) => Response.json(body, { status });

export async function POST(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return json(401, { error: "Send the API key as: Authorization: Bearer <key>" });
  const key = await db().apiKey.findUnique({ where: { keyHash: sha256(token) } });
  if (!key || !key.active) return json(401, { error: "Unknown or revoked API key" });

  const now = Date.now();
  const window = windows.get(key.id);
  if (window && window.resetAt > now) {
    if (window.count >= PER_MINUTE) return json(429, { error: "Too many requests; try again in a minute" });
    window.count++;
  } else {
    windows.set(key.id, { count: 1, resetAt: now + 60_000 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json(400, { error: "The body must be JSON" });
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return json(422, { error: "Invalid enquiry", fields: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0] ?? "body"), i.message])) });
  }
  const input = parsed.data;
  const mobile = normaliseMobile(input.mobile);
  if (!mobile && !input.email) return json(422, { error: "Invalid enquiry", fields: { mobile: "A mobile number or an email is required" } });

  if (mobile) {
    const existing = await db().enquiry.findFirst({
      where: { mobile, stage: "NEW", createdAt: { gte: new Date(now - DAY_MS) } },
      orderBy: { createdAt: "desc" },
      select: { id: true, ref: true },
    });
    if (existing) return json(200, { ref: existing.ref, id: existing.id, duplicate: true });
  }

  const [campaign, specialty] = await Promise.all([
    input.campaignCode ? db().campaign.findUnique({ where: { code: input.campaignCode.toUpperCase() }, select: { id: true, specialtyId: true } }) : null,
    input.specialty ? db().specialty.findFirst({ where: { name: { equals: input.specialty, mode: "insensitive" } }, select: { id: true } }) : null,
  ]);
  const country = input.country || "India";
  const createdAt = new Date(now);
  const enquiry = await db().enquiry.create({
    data: {
      ref: await nextEnquiryRef(createdAt),
      name: input.name,
      mobile,
      email: input.email ?? null,
      city: input.city ?? null,
      country,
      vertical: country.toLowerCase() === "india" ? "BRAND" : "INTERNATIONAL",
      source: input.source ?? "WEBSITE",
      channel: "API",
      interest: input.interest ?? null,
      notes: input.notes ?? null,
      campaignId: campaign?.id ?? null,
      specialtyId: specialty?.id ?? campaign?.specialtyId ?? null,
    },
  });
  await db().apiKey.update({ where: { id: key.id }, data: { lastUsedAt: createdAt } });
  await audit({ actor: `api:${key.name}`, action: "create", entity: "Enquiry", entityId: enquiry.id, summary: `Enquiry ${enquiry.ref} received from ${key.name}` });
  return json(201, { ref: enquiry.ref, id: enquiry.id, duplicate: false });
}
