import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requireUser } from "@/lib/auth/session";
import { flatParams } from "@/lib/data/enquiries";
import { db } from "@/lib/db";
import { ACCOUNT_TYPE_LABEL, CONTACT_TYPE_LABEL, OPP_STAGE_LABEL, STAGE_LABEL, STAGE_TONE } from "@/lib/labels";

export const metadata: Metadata = { title: "Search" };

type Hit = { href: string; title: string; sub: string; badge?: React.ReactNode };

export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const q = (flatParams(await searchParams).q ?? "").trim();
  const digits = q.replace(/\D/g, "");
  const text = { contains: q, mode: "insensitive" as const };
  const byMobile = digits.length >= 4 ? [{ mobile: { contains: digits } }] : [];

  const groups: { title: string; hits: Hit[] }[] = [];
  if (q.length >= 2) {
    const [enquiries, patients, people, accounts, campaigns, tieups] = await Promise.all([
      db().enquiry.findMany({ where: { OR: [{ name: text }, { ref: text }, ...byMobile] }, orderBy: { createdAt: "desc" }, take: 8 }),
      db().patient.findMany({ where: { OR: [{ name: text }, { mrn: text }, ...byMobile] }, orderBy: { createdAt: "desc" }, take: 8 }),
      db().contact.findMany({ where: { active: true, OR: [{ name: text }, ...byMobile] }, take: 8, include: { account: { select: { id: true, name: true } } } }),
      db().account.findMany({ where: { OR: [{ name: text }, { city: text }] }, take: 8 }),
      db().campaign.findMany({ where: { OR: [{ name: text }, { code: text }] }, orderBy: { goLiveDate: "desc" }, take: 5 }),
      db().opportunity.findMany({ where: { name: text }, take: 5, include: { account: { select: { name: true } } } }),
    ]);
    groups.push(
      { title: "Enquiries", hits: enquiries.map((e) => ({ href: `/enquiries/${e.id}`, title: e.name, sub: `${e.ref} · ${e.mobile ?? e.email ?? ""} · ${e.interest ?? ""}`, badge: <Badge tone={STAGE_TONE[e.stage]}>{STAGE_LABEL[e.stage]}</Badge> })) },
      { title: "Patients", hits: patients.map((p) => ({ href: `/patients/${p.id}`, title: p.name, sub: [p.mrn ? `MRN ${p.mrn}` : null, p.mobile, p.city].filter(Boolean).join(" · ") })) },
      { title: "Doctors and people", hits: people.map((c) => ({ href: c.type === "DOCTOR" ? `/doctors/${c.id}` : c.account ? `/accounts/${c.account.id}` : "/accounts", title: c.name, sub: [CONTACT_TYPE_LABEL[c.type], c.account?.name, c.city].filter(Boolean).join(" · ") })) },
      { title: "Accounts", hits: accounts.map((a) => ({ href: `/accounts/${a.id}`, title: a.name, sub: [ACCOUNT_TYPE_LABEL[a.type], a.city].filter(Boolean).join(" · ") })) },
      { title: "Campaigns", hits: campaigns.map((c) => ({ href: `/campaigns/${c.id}`, title: c.name, sub: `${c.code} · ${c.stream}` })) },
      { title: "Tie-ups", hits: tieups.map((o) => ({ href: `/tieups/${o.id}`, title: o.name, sub: `${o.account.name} · ${OPP_STAGE_LABEL[o.stage]}` })) },
    );
  }
  const found = groups.filter((g) => g.hits.length > 0);

  return (
    <>
      <PageHeader kicker="Search" title={q ? `Results for “${q}”` : "Search the CRM"} />
      <form action="/search" role="search" className="relative mb-5 max-w-xl">
        <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
        <input name="q" type="search" defaultValue={q} autoFocus placeholder="A name, mobile number, MRN, reference or campaign code" aria-label="Search the CRM" className="h-11 w-full rounded-full border border-line-strong bg-card pl-11 pr-4 text-sm focus:border-blue" />
      </form>
      {q.length < 2 ? (
        <p className="text-sm text-ink-3">Type at least two characters.</p>
      ) : found.length === 0 ? (
        <p className="text-sm text-ink-2">Nothing matches. Check the spelling, or try the mobile number.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {found.map((group) => (
            <Card key={group.title} className="self-start">
              <CardHeader title={group.title} count={group.hits.length} />
              <ul className="divide-y divide-line">
                {group.hits.map((hit) => (
                  <li key={hit.href + hit.title}>
                    <Link href={hit.href} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-shell/50 sm:px-5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-navy">{hit.title}</p>
                        <p className="truncate text-xs text-ink-3">{hit.sub}</p>
                      </div>
                      {hit.badge}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
