import type { Metadata } from "next";
import Link from "next/link";
import { LayoutList, SquareKanban } from "lucide-react";
import { saveOpportunity, setOpportunityStage } from "@/actions/tieups";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { FormDialog } from "@/components/ui/form-dialog";
import { KpiTile } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { StageBoard, type BoardColumn } from "@/components/ui/stage-board";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { can } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { flatParams } from "@/lib/data/enquiries";
import { getAccountOptions, getLookups } from "@/lib/data/lookups";
import { sum } from "@/lib/data/series";
import { daysBetween, fmtDate, fmtShortDate, startOfMonth } from "@/lib/dates";
import { db } from "@/lib/db";
import { opportunityFields } from "@/lib/form-fields";
import { inrCompact } from "@/lib/format";
import type { Prisma } from "@/lib/generated/prisma/client";
import { OpportunityStage, OpportunityType } from "@/lib/generated/prisma/enums";
import { OPP_OPEN_STAGES, OPP_STAGE_LABEL, OPP_STAGE_TONE, OPP_TYPE_LABEL, options } from "@/lib/labels";

export const metadata: Metadata = { title: "Tie-ups" };

export default async function TieupsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = flatParams(await searchParams);
  const now = new Date();
  const list = params.view === "list";
  const canEdit = can(user.role, "tieups.write");

  const where: Prisma.OpportunityWhereInput = {};
  if (params.type && params.type in OpportunityType) where.type = params.type as OpportunityType;
  if (params.stage && params.stage in OpportunityStage) where.stage = params.stage as OpportunityStage;
  if (params.owner === "me") where.ownerId = user.id;
  else if (params.owner) where.ownerId = params.owner;
  const q = params.q?.trim();
  if (q) where.OR = [{ name: { contains: q, mode: "insensitive" } }, { account: { name: { contains: q, mode: "insensitive" } } }];

  const [lookups, accounts, rows] = await Promise.all([
    getLookups(),
    getAccountOptions(),
    db().opportunity.findMany({ where, orderBy: [{ expectedClose: "asc" }, { createdAt: "desc" }], include: { account: { select: { id: true, name: true } }, owner: { select: { name: true } } } }),
  ]);
  const open = rows.filter((o) => o.stage !== "WON" && o.stage !== "LOST");
  const yearStart = startOfMonth(now, -11);
  const won = rows.filter((o) => o.stage === "WON" && o.closedAt && o.closedAt >= yearStart);
  const lost = rows.filter((o) => o.stage === "LOST" && o.closedAt && o.closedAt >= yearStart);
  const overdue = open.filter((o) => o.expectedClose && o.expectedClose < now);

  const columns: BoardColumn[] = [...OPP_OPEN_STAGES, "WON" as const].map((stage) => {
    const inStage = (stage === "WON" ? won : open.filter((o) => o.stage === stage)).slice().sort((a, b) => (b.expectedValue ?? 0) - (a.expectedValue ?? 0));
    return {
      stage,
      label: stage === "WON" ? "Won, last 12 months" : OPP_STAGE_LABEL[stage],
      total: inStage.length,
      meta: inrCompact(sum(inStage, (o) => o.expectedValue)),
      cards: inStage.slice(0, 15).map((o) => ({
        id: o.id,
        href: `/tieups/${o.id}`,
        title: o.name,
        sub: OPP_TYPE_LABEL[o.type],
        foot: o.owner?.name ?? "Unassigned",
        side: stage === "WON" ? inrCompact(o.expectedValue) : o.expectedClose ? fmtShortDate(o.expectedClose) : inrCompact(o.expectedValue),
        alert: stage !== "WON" && !!o.expectedClose && o.expectedClose < now,
      })),
    };
  });
  const query = (view?: string) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v && k !== "view") p.set(k, v);
    if (view) p.set("view", view);
    const s = p.toString();
    return s ? `/tieups?${s}` : "/tieups";
  };

  return (
    <>
      <PageHeader kicker="Business development" title="Tie-ups" sub="Corporate, insurance, clinic and international partnerships being pursued, from first identified to signed.">
        {canEdit && (
          <FormDialog title="New tie-up" triggerLabel="New tie-up" triggerVariant="primary" triggerSize="md" triggerIcon="plus" action={saveOpportunity} fields={opportunityFields({ owners: lookups.ownerOptions, accounts })} values={{ type: "CORPORATE_TIEUP", ownerId: user.id }} submitLabel="Create tie-up" />
        )}
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Open pipeline" value={inrCompact(sum(open, (o) => o.expectedValue))} sub={`${open.length} tie-ups in progress`} />
        <KpiTile label="Won, last 12 months" value={won.length} sub={`${inrCompact(sum(won, (o) => o.expectedValue))} expected a year`} tone="good" />
        <KpiTile label="Win rate" value={won.length + lost.length ? `${Math.round((won.length / (won.length + lost.length)) * 100)}%` : "—"} sub={`${won.length} won, ${lost.length} lost`} />
        <KpiTile label="Past expected close" value={overdue.length} sub="Open, and the date has gone by" tone={overdue.length ? "accent" : "good"} />
      </div>

      <Card>
        <FilterBar
          searchPlaceholder="Tie-up or account"
          filters={[
            { name: "type", label: "Type", options: options(OPP_TYPE_LABEL) },
            ...(list ? [{ name: "stage", label: "Stage", options: options(OPP_STAGE_LABEL) }] : []),
            { name: "owner", label: "Owner", options: [{ value: "me", label: "Me" }, ...lookups.ownerOptions] },
          ]}
        >
          <div className="flex rounded-full border border-line-strong p-0.5" role="group" aria-label="View">
            <Link href={query()} aria-current={!list ? "true" : undefined} className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] ${!list ? "bg-navy font-semibold text-white" : "text-ink-2"}`}>
              <SquareKanban size={14} aria-hidden /> Board
            </Link>
            <Link href={query("list")} aria-current={list ? "true" : undefined} className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] ${list ? "bg-navy font-semibold text-white" : "text-ink-2"}`}>
              <LayoutList size={14} aria-hidden /> List
            </Link>
          </div>
        </FilterBar>
        {!list ? (
          <StageBoard columns={columns} canEdit={canEdit} onMove={setOpportunityStage} />
        ) : rows.length === 0 ? (
          <EmptyState title="No tie-ups match" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Tie-up</Th>
                <Th>Account</Th>
                <Th>Stage</Th>
                <Th right>Expected value</Th>
                <Th>Expected close</Th>
                <Th>Owner</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => {
                const isOpen = o.stage !== "WON" && o.stage !== "LOST";
                const late = isOpen && o.expectedClose && o.expectedClose < now;
                return (
                  <Tr key={o.id}>
                    <Td>
                      <Link href={`/tieups/${o.id}`} className="font-semibold text-navy hover:underline">
                        {o.name}
                      </Link>
                      <p className="text-xs text-ink-3">{OPP_TYPE_LABEL[o.type]}</p>
                    </Td>
                    <Td>
                      <Link href={`/accounts/${o.account.id}`} className="hover:text-blue-ink hover:underline">
                        {o.account.name}
                      </Link>
                    </Td>
                    <Td>
                      <Badge tone={OPP_STAGE_TONE[o.stage]}>{OPP_STAGE_LABEL[o.stage]}</Badge>
                    </Td>
                    <Td right>{inrCompact(o.expectedValue)}</Td>
                    <Td className="whitespace-nowrap">
                      {isOpen ? (
                        <span className={late ? "font-semibold text-crimson" : undefined}>
                          {o.expectedClose ? fmtDate(o.expectedClose) : "—"}
                          {late && ` · ${daysBetween(o.expectedClose!, now)} days late`}
                        </span>
                      ) : (
                        <span className="text-ink-3">Closed {fmtDate(o.closedAt)}</span>
                      )}
                    </Td>
                    <Td>{o.owner?.name ?? "—"}</Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
