import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { saveAccount } from "@/actions/network";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { FormDialog } from "@/components/ui/form-dialog";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { can } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { flatParams } from "@/lib/data/enquiries";
import { getLookups } from "@/lib/data/lookups";
import { fmtDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { accountFields } from "@/lib/form-fields";
import type { Prisma } from "@/lib/generated/prisma/client";
import { AccountStatus, AccountType, Vertical } from "@/lib/generated/prisma/enums";
import { ACCOUNT_STATUS_LABEL, ACCOUNT_STATUS_TONE, ACCOUNT_TYPE_LABEL, AGREEMENT_STATE_LABEL, AGREEMENT_STATE_TONE, VERTICAL_LABEL, options } from "@/lib/labels";
import { agreementState } from "@/lib/metrics";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Accounts" };

const PAGE_SIZE = 25;

export default async function AccountsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = flatParams(await searchParams);
  const page = Math.max(1, Number(params.page) || 1);
  const now = new Date();

  const where: Prisma.AccountWhereInput = {};
  if (params.type && params.type in AccountType) where.type = params.type as AccountType;
  if (params.vertical && params.vertical in Vertical) where.vertical = params.vertical as Vertical;
  if (params.status && params.status in AccountStatus) where.status = params.status as AccountStatus;
  if (params.territory) where.territoryId = params.territory;
  if (params.owner === "me") where.ownerId = user.id;
  else if (params.owner) where.ownerId = params.owner;
  const q = params.q?.trim();
  if (q) where.OR = [{ name: { contains: q, mode: "insensitive" } }, { city: { contains: q, mode: "insensitive" } }];

  const [lookups, settings, total, rows] = await Promise.all([
    getLookups(),
    getSettings(),
    db().account.count({ where }),
    db().account.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        owner: { select: { name: true } },
        agreements: { where: { status: "ACTIVE", renewedById: null }, orderBy: { endDate: "desc" }, take: 1 },
        _count: { select: { contacts: true, opportunities: { where: { stage: { notIn: ["WON", "LOST"] } } } } },
      },
    }),
  ]);

  return (
    <>
      <PageHeader kicker="Business development" title="Accounts" sub="Clinics and hospitals, corporates, insurers and TPAs, schemes, facilitators and associations.">
        <Link href="/api/export/accounts" className={buttonClass("outline", "md")} prefetch={false}>
          <Download size={16} aria-hidden /> Export
        </Link>
        {can(user.role, "network.write") && (
          <FormDialog
            title="New account"
            triggerLabel="New account"
            triggerVariant="primary"
            triggerSize="md"
            triggerIcon="plus"
            action={saveAccount}
            fields={accountFields({ owners: lookups.ownerOptions, territories: lookups.territoryOptions })}
            values={{ status: "PROSPECT", vertical: user.vertical ?? "CORPORATE", type: "CORPORATE", ownerId: user.id, country: "India" }}
            submitLabel="Create account"
          />
        )}
      </PageHeader>
      <Card>
        <FilterBar
          searchPlaceholder="Name or town"
          filters={[
            { name: "type", label: "Type", options: options(ACCOUNT_TYPE_LABEL) },
            { name: "vertical", label: "Vertical", options: options(VERTICAL_LABEL) },
            { name: "status", label: "Status", options: options(ACCOUNT_STATUS_LABEL) },
            { name: "territory", label: "Territory", options: lookups.territoryOptions },
            { name: "owner", label: "Owner", options: [{ value: "me", label: "Me" }, ...lookups.ownerOptions] },
          ]}
        />
        {total === 0 ? (
          <EmptyState title="No accounts match" hint="Clear a filter, or create the account." />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Account</Th>
                  <Th>Type</Th>
                  <Th>Status</Th>
                  <Th>Agreement</Th>
                  <Th right>Open tie-ups</Th>
                  <Th right>People</Th>
                  <Th>Owner</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const agreement = a.agreements[0];
                  const state = agreement ? agreementState(agreement, now, settings.agreementAlertDays) : null;
                  return (
                    <Tr key={a.id}>
                      <Td>
                        <Link href={`/accounts/${a.id}`} className="font-semibold text-navy hover:underline">
                          {a.name}
                        </Link>
                        <p className="text-xs text-ink-3">{[a.city, a.country !== "India" ? a.country : null].filter(Boolean).join(", ") || "—"}</p>
                      </Td>
                      <Td>
                        <p>{ACCOUNT_TYPE_LABEL[a.type]}</p>
                        <p className="text-xs text-ink-3">{VERTICAL_LABEL[a.vertical]}</p>
                      </Td>
                      <Td>
                        <Badge tone={ACCOUNT_STATUS_TONE[a.status]}>{ACCOUNT_STATUS_LABEL[a.status]}</Badge>
                      </Td>
                      <Td>
                        {agreement && state ? (
                          <>
                            <Badge tone={AGREEMENT_STATE_TONE[state]}>{AGREEMENT_STATE_LABEL[state]}</Badge>
                            <p className="mt-0.5 text-xs text-ink-3">to {fmtDate(agreement.endDate)}</p>
                          </>
                        ) : (
                          <span className="text-ink-3">None</span>
                        )}
                      </Td>
                      <Td right>{a._count.opportunities || "—"}</Td>
                      <Td right>{a._count.contacts || "—"}</Td>
                      <Td>{a.owner?.name ?? "—"}</Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} params={params} basePath="/accounts" />
          </>
        )}
      </Card>
    </>
  );
}
