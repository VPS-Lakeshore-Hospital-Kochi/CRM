import Link from "next/link";
import { saveAgreement, terminateAgreement } from "@/actions/tieups";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { FormDialog } from "@/components/ui/form-dialog";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { DAY_MS, dateInputValue, daysBetween, fmtDate } from "@/lib/dates";
import { agreementFields, formValues } from "@/lib/form-fields";
import { AGREEMENT_STATE_LABEL, AGREEMENT_STATE_TONE, AGREEMENT_TYPE_LABEL } from "@/lib/labels";
import type { AgreementState } from "@/lib/metrics";

export type AgreementRow = {
  id: string;
  title: string;
  type: string;
  status: string;
  startDate: Date;
  endDate: Date;
  terms: string | null;
  documentRef: string | null;
  ownerId: string | null;
  accountId: string;
  account?: { id: string; name: string };
  owner: { name: string } | null;
  state: AgreementState;
};

/** The agreement register, used on the Agreements page and on each account. */
export function AgreementsTable({ rows, now, owners, canEdit, showAccount = true, empty = "No agreements" }: { rows: AgreementRow[]; now: Date; owners: { value: string; label: string }[]; canEdit: boolean; showAccount?: boolean; empty?: string }) {
  if (rows.length === 0) return <EmptyState title={empty} />;
  const fields = agreementFields({ owners, accounts: null });
  const editFields = agreementFields({ owners, accounts: null }, true);
  return (
    <Table>
      <thead>
        <tr>
          <Th>Agreement</Th>
          {showAccount && <Th>Account</Th>}
          <Th>Period</Th>
          <Th>Status</Th>
          <Th>Owner</Th>
          {canEdit && <Th />}
        </tr>
      </thead>
      <tbody>
        {rows.map((a) => {
          const days = daysBetween(now, a.endDate);
          const live = a.state === "ACTIVE" || a.state === "EXPIRING" || a.state === "EXPIRED";
          const termMs = a.endDate.getTime() - a.startDate.getTime();
          return (
            <Tr key={a.id}>
              <Td>
                <p className="font-semibold text-ink">{a.title}</p>
                <p className="text-xs text-ink-3">
                  {AGREEMENT_TYPE_LABEL[a.type]}
                  {a.documentRef && ` · ${a.documentRef}`}
                </p>
                {a.terms && <p className="mt-1 max-w-[26rem] text-xs text-ink-2">{a.terms}</p>}
              </Td>
              {showAccount && (
                <Td>
                  {a.account && (
                    <Link href={`/accounts/${a.account.id}`} className="hover:text-blue-ink hover:underline">
                      {a.account.name}
                    </Link>
                  )}
                </Td>
              )}
              <Td className="whitespace-nowrap">
                <p className="num">
                  {fmtDate(a.startDate)} – {fmtDate(a.endDate)}
                </p>
                {live && <p className={`text-xs ${days < 0 ? "font-semibold text-crit" : a.state === "EXPIRING" ? "font-semibold text-warn" : "text-ink-3"}`}>{days < 0 ? `Lapsed ${-days} days ago` : days === 0 ? "Ends today" : `${days} days left`}</p>}
              </Td>
              <Td>
                <Badge tone={AGREEMENT_STATE_TONE[a.state]}>{AGREEMENT_STATE_LABEL[a.state]}</Badge>
              </Td>
              <Td>{a.owner?.name ?? "—"}</Td>
              {canEdit && (
                <Td>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {(a.state === "EXPIRING" || a.state === "EXPIRED") && (
                      <FormDialog
                        title={`Renew: ${a.title}`}
                        description="Creates the next agreement and marks this one as renewed."
                        triggerLabel="Renew"
                        triggerVariant="soft"
                        triggerIcon="renew"
                        action={saveAgreement}
                        fields={fields}
                        values={{ title: a.title, type: a.type, ownerId: a.ownerId, terms: a.terms, startDate: dateInputValue(new Date(a.endDate.getTime() + DAY_MS)), endDate: dateInputValue(new Date(a.endDate.getTime() + termMs)) }}
                        hidden={{ accountId: a.accountId, renewsId: a.id }}
                        submitLabel="Renew agreement"
                      />
                    )}
                    <FormDialog title="Edit agreement" triggerLabel="Edit" triggerVariant="ghost" action={saveAgreement} fields={editFields} values={formValues(editFields, a)} hidden={{ id: a.id, accountId: a.accountId }} />
                    {live && (
                      <ActionButton action={terminateAgreement.bind(null, a.id)} variant="ghost" confirm="Terminate?">
                        Terminate
                      </ActionButton>
                    )}
                  </div>
                </Td>
              )}
            </Tr>
          );
        })}
      </tbody>
    </Table>
  );
}
