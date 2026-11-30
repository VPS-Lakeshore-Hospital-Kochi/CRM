import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { saveAgreement } from "@/actions/tieups";
import { AgreementsTable } from "@/components/agreements-table";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { FormDialog } from "@/components/ui/form-dialog";
import { KpiTile } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { can } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { flatParams } from "@/lib/data/enquiries";
import { getAccountOptions, getLookups } from "@/lib/data/lookups";
import { DAY_MS, dateInputValue } from "@/lib/dates";
import { db } from "@/lib/db";
import { agreementFields } from "@/lib/form-fields";
import type { Prisma } from "@/lib/generated/prisma/client";
import { AgreementType } from "@/lib/generated/prisma/enums";
import { AGREEMENT_TYPE_LABEL, options } from "@/lib/labels";
import { agreementState, type AgreementState } from "@/lib/metrics";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Agreements" };

const VIEWS: { key: string; label: string; states: AgreementState[] }[] = [
  { key: "attention", label: "Needs attention", states: ["EXPIRING", "EXPIRED"] },
  { key: "active", label: "In force", states: ["ACTIVE", "EXPIRING"] },
  { key: "all", label: "All", states: ["DRAFT", "ACTIVE", "EXPIRING", "EXPIRED", "RENEWED", "TERMINATED"] },
];

export default async function AgreementsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = flatParams(await searchParams);
  const now = new Date();
  const view = VIEWS.find((v) => v.key === params.view) ?? VIEWS[0];
  const canEdit = can(user.role, "agreements.write");

  const where: Prisma.AgreementWhereInput = {};
  if (params.type && params.type in AgreementType) where.type = params.type as AgreementType;
  if (params.owner === "me") where.ownerId = user.id;
  else if (params.owner) where.ownerId = params.owner;
  const q = params.q?.trim();
  if (q) where.OR = [{ title: { contains: q, mode: "insensitive" } }, { account: { name: { contains: q, mode: "insensitive" } } }];

  const [lookups, settings, accounts, all] = await Promise.all([
    getLookups(),
    getSettings(),
    getAccountOptions(),
    db().agreement.findMany({ where, orderBy: { endDate: "asc" }, include: { account: { select: { id: true, name: true } }, owner: { select: { name: true } } } }),
  ]);
  // The register is small and its states are derived from dates, so it is filtered here.
  const rows = all.map((a) => ({ ...a, state: agreementState(a, now, settings.agreementAlertDays) }));
  const count = (states: AgreementState[]) => rows.filter((r) => states.includes(r.state)).length;
  const shown = rows.filter((r) => view.states.includes(r.state));
  const href = (key: string) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v && k !== "view") p.set(k, v);
    if (key !== VIEWS[0].key) p.set("view", key);
    const s = p.toString();
    return s ? `/agreements?${s}` : "/agreements";
  };

  return (
    <>
      <PageHeader kicker="Business development" title="Agreements" sub="MoUs, empanelments, rate contracts and facilitator agreements — and when each one runs out.">
        <Link href="/api/export/agreements" className={buttonClass("outline", "md")} prefetch={false}>
          <Download size={16} aria-hidden /> Export
        </Link>
        {canEdit && (
          <FormDialog title="New agreement" triggerLabel="New agreement" triggerVariant="primary" triggerSize="md" triggerIcon="plus" action={saveAgreement} fields={agreementFields({ owners: lookups.ownerOptions, accounts })} values={{ type: "MOU", ownerId: user.id, startDate: dateInputValue(now), endDate: dateInputValue(new Date(now.getTime() + 365 * DAY_MS)) }} submitLabel="Create agreement" />
        )}
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="In force" value={count(["ACTIVE", "EXPIRING"])} sub="Active agreements" />
        <KpiTile label={`Expiring in ${settings.agreementAlertDays} days`} value={count(["EXPIRING"])} sub="Start the renewal now" tone={count(["EXPIRING"]) ? "warn" : "good"} href="/agreements" />
        <KpiTile label="Lapsed, not renewed" value={count(["EXPIRED"])} sub="Renew or close out" tone={count(["EXPIRED"]) ? "crit" : "good"} href="/agreements" />
        <KpiTile label="Renewed" value={count(["RENEWED"])} sub="Earlier terms, kept for the record" />
      </div>

      <Tabs current={view.key} tabs={VIEWS.map((v) => ({ key: v.key, label: v.label, href: href(v.key), count: count(v.states) }))} />

      <Card>
        <FilterBar searchPlaceholder="Agreement or account" filters={[{ name: "type", label: "Type", options: options(AGREEMENT_TYPE_LABEL) }, { name: "owner", label: "Owner", options: [{ value: "me", label: "Me" }, ...lookups.ownerOptions] }]} />
        <AgreementsTable rows={shown} now={now} owners={lookups.ownerOptions} canEdit={canEdit} empty={view.key === "attention" ? "Nothing is expiring or lapsed" : "No agreements match"} />
      </Card>
    </>
  );
}
