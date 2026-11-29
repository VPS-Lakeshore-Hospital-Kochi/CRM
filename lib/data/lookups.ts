import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { ROLE_LABEL } from "@/lib/labels";

type Option = { value: string; label: string };

/** The short lists every form and filter needs. Looked up once per request. */
export const getLookups = cache(async () => {
  const [users, specialties, territories] = await Promise.all([
    db().user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true, vertical: true, territoryId: true } }),
    db().specialty.findMany({ where: { active: true }, orderBy: { sort: "asc" }, select: { id: true, name: true } }),
    db().territory.findMany({ orderBy: { sort: "asc" }, select: { id: true, name: true } }),
  ]);
  return {
    users,
    userOptions: users.map((u): Option => ({ value: u.id, label: `${u.name} · ${ROLE_LABEL[u.role]}` })),
    ownerOptions: users.filter((u) => u.role !== "LEADERSHIP").map((u): Option => ({ value: u.id, label: u.name })),
    specialtyOptions: specialties.map((s): Option => ({ value: s.id, label: s.name })),
    territoryOptions: territories.map((t): Option => ({ value: t.id, label: t.name })),
  };
});

/** Referring doctors for a picker: name, with the town to tell namesakes apart. */
export const getDoctorOptions = cache(async (): Promise<Option[]> => {
  const doctors = await db().contact.findMany({ where: { type: "DOCTOR", active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, city: true } });
  return doctors.map((d) => ({ value: d.id, label: d.city ? `${d.name} · ${d.city}` : d.name }));
});

/** Everyone a visit can be logged against: doctors and key people, with where they are. */
export const getPeopleOptions = cache(async (): Promise<Option[]> => {
  const people = await db().contact.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, city: true, type: true, account: { select: { name: true } } } });
  return people.map((p) => ({ value: p.id, label: `${p.name} · ${p.type === "DOCTOR" ? (p.city ?? p.account?.name ?? "") : (p.account?.name ?? p.city ?? "")}` }));
});

export const getAccountOptions = cache(async (): Promise<Option[]> => {
  const accounts = await db().account.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  return accounts.map((a) => ({ value: a.id, label: a.name }));
});

/** Campaigns that could plausibly have produced an enquiry today: live, or ended recently. */
export const getCampaignOptions = cache(async (): Promise<Option[]> => {
  const since = new Date(Date.now() - 120 * 86_400_000);
  const campaigns = await db().campaign.findMany({
    where: { status: { not: "CANCELLED" }, goLiveDate: { gte: since } },
    orderBy: { goLiveDate: "desc" },
    select: { id: true, name: true, code: true },
  });
  return campaigns.map((c) => ({ value: c.id, label: `${c.name} (${c.code})` }));
});
