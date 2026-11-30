import type { Metadata } from "next";
import Link from "next/link";
import { savePatient } from "@/actions/patients";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { FormDialog } from "@/components/ui/form-dialog";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { can } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { flatParams } from "@/lib/data/enquiries";
import { fmtDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { PATIENT_FIELDS } from "@/lib/form-fields";
import type { Prisma } from "@/lib/generated/prisma/client";

export const metadata: Metadata = { title: "Patients" };

const PAGE_SIZE = 25;

export default async function PatientsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = flatParams(await searchParams);
  const page = Math.max(1, Number(params.page) || 1);
  const q = params.q?.trim();
  const digits = q?.replace(/\D/g, "") ?? "";

  const where: Prisma.PatientWhereInput = {};
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { mrn: { contains: q, mode: "insensitive" } },
      ...(digits.length >= 4 ? [{ mobile: { contains: digits } }] : []),
    ];
  }
  if (params.consent === "yes") where.consentMarketing = true;
  if (params.consent === "no") where.consentMarketing = false;
  if (params.consent === "dnc") where.doNotContact = true;

  const [total, rows] = await Promise.all([
    db().patient.count({ where }),
    db().patient.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, include: { _count: { select: { enquiries: true } } } }),
  ]);

  return (
    <>
      <PageHeader kicker="Patients" title="Patients" sub="The people behind the enquiries: who they are, how to reach them, and what they have agreed to.">
        {can(user.role, "enquiries.write") && (
          <FormDialog title="New patient" triggerLabel="New patient" triggerVariant="primary" triggerSize="md" triggerIcon="plus" action={savePatient} fields={PATIENT_FIELDS} values={{ country: "India" }} submitLabel="Create patient" />
        )}
      </PageHeader>
      <Card>
        <FilterBar
          searchPlaceholder="Name, mobile or MRN"
          filters={[{ name: "consent", label: "Consent", options: [{ value: "yes", label: "Agreed to marketing" }, { value: "no", label: "No marketing consent" }, { value: "dnc", label: "Do not contact" }] }]}
        />
        {total === 0 ? (
          <EmptyState title="No patients match" hint="Patients are created from enquiries, or added here." />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Patient</Th>
                  <Th>MRN</Th>
                  <Th>Place</Th>
                  <Th>Consent</Th>
                  <Th right>Enquiries</Th>
                  <Th>Added</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <Tr key={p.id}>
                    <Td>
                      <Link href={`/patients/${p.id}`} className="font-semibold text-navy hover:underline">
                        {p.name}
                      </Link>
                      <p className="num text-xs text-ink-3">{p.mobile ?? p.email ?? "no contact"}</p>
                    </Td>
                    <Td className="num">{p.mrn ?? "—"}</Td>
                    <Td>{[p.city, p.country !== "India" ? p.country : null].filter(Boolean).join(", ") || "—"}</Td>
                    <Td>{p.doNotContact ? <Badge tone="crit">Do not contact</Badge> : p.consentMarketing ? <Badge tone="good">Agreed</Badge> : <Badge tone="outline">Not given</Badge>}</Td>
                    <Td right>{p._count.enquiries}</Td>
                    <Td className="whitespace-nowrap">{fmtDate(p.createdAt)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} params={params} basePath="/patients" />
          </>
        )}
      </Card>
    </>
  );
}
