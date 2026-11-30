import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { createApiKey, revokeApiKey, saveSettings, saveTargets, saveUser } from "@/actions/admin";
import { ImportPanel } from "@/components/import-panel";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader, DetailList } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { FormDialog, type FieldDef } from "@/components/ui/form-dialog";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, Table, Td, Th, Tr } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { requireCapability } from "@/lib/auth/session";
import { flatParams } from "@/lib/data/enquiries";
import { getLookups } from "@/lib/data/lookups";
import { fmtDateTime, fmtMonth, monthKey, parseMonthKey, startOfMonth } from "@/lib/dates";
import { db } from "@/lib/db";
import { inrCompact, num } from "@/lib/format";
import { IMPORT_COLUMNS } from "@/lib/import-plan";
import { ROLE_LABEL, TARGET_METRIC_LABEL, VERTICAL_LABEL, options } from "@/lib/labels";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Administration" };

const TABS = [
  { key: "users", label: "Users" },
  { key: "targets", label: "Targets" },
  { key: "settings", label: "Settings" },
  { key: "import", label: "Import" },
  { key: "keys", label: "API keys" },
  { key: "audit", label: "Audit log" },
];
const VERTICALS = Object.keys(VERTICAL_LABEL);
const PLAIN_METRICS = ["ENQUIRIES", "WALK_INS", "ADMISSIONS", "INTERNATIONAL_ADMISSIONS", "DOCTOR_VISITS", "CMES", "CAMPS", "NEW_TIEUPS", "MARKETING_SPEND"];

export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireCapability("admin");
  const params = flatParams(await searchParams);
  const tab = TABS.some((t) => t.key === params.tab) ? params.tab! : "users";
  return (
    <>
      <PageHeader kicker="Insight" title="Administration" sub="Who can sign in, what the teams are aiming for, and how the CRM behaves." />
      <Tabs current={tab} tabs={TABS.map((t) => ({ ...t, href: `/admin?tab=${t.key}` }))} />
      {tab === "users" && <Users selfId={user.id} />}
      {tab === "targets" && <Targets params={params} />}
      {tab === "settings" && <Settings />}
      {tab === "import" && (
        <Card>
          <CardHeader title="Import from a file" hint="Bring in the existing doctor list and client list. Nothing is written until the file has been checked." />
          <ImportPanel columns={{ doctors: IMPORT_COLUMNS.doctors.map(({ header, required, note }) => ({ header, required, note })), accounts: IMPORT_COLUMNS.accounts.map(({ header, required, note }) => ({ header, required, note })) }} />
        </Card>
      )}
      {tab === "keys" && <Keys />}
      {tab === "audit" && <Audit params={params} />}
    </>
  );
}

async function Users({ selfId }: { selfId: string }) {
  const [users, lookups] = await Promise.all([db().user.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], include: { territory: { select: { name: true } } } }), getLookups()]);
  const fields = (editing: boolean): FieldDef[] => [
    { name: "name", label: "Name", required: true },
    { name: "email", label: "Email", type: "email", required: true },
    { name: "role", label: "Role", type: "select", required: true, options: options(ROLE_LABEL) },
    { name: "vertical", label: "Vertical", type: "select", options: options(VERTICAL_LABEL) },
    { name: "designation", label: "Designation" },
    { name: "territoryId", label: "HQ / territory", type: "select", options: lookups.territoryOptions },
    { name: "password", label: editing ? "New password" : "Initial password", type: "password", required: !editing, hint: editing ? "Leave empty to keep the current one. Setting it signs the person out." : "At least 10 characters. Ask them to change it." },
    { name: "active", label: "Can sign in", type: "checkbox", wide: true },
  ];
  return (
    <Card>
      <CardHeader title="Users" count={users.filter((u) => u.active).length}>
        <FormDialog title="New user" triggerLabel="New user" triggerVariant="primary" triggerIcon="user" action={saveUser} fields={fields(false)} values={{ role: "BD_EXECUTIVE", active: true }} submitLabel="Create user" />
      </CardHeader>
      <Table>
        <thead>
          <tr>
            <Th>Person</Th>
            <Th>Role</Th>
            <Th>Vertical</Th>
            <Th>HQ</Th>
            <Th>Last signed in</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <Tr key={u.id} className={u.active ? undefined : "opacity-60"}>
              <Td>
                <p className="font-semibold">
                  {u.name} {u.id === selfId && <span className="font-normal text-ink-3">(you)</span>}
                </p>
                <p className="text-xs text-ink-3">{u.email}</p>
              </Td>
              <Td>
                <p>{ROLE_LABEL[u.role]}</p>
                <p className="text-xs text-ink-3">{u.designation}</p>
              </Td>
              <Td>{u.vertical ? VERTICAL_LABEL[u.vertical] : "—"}</Td>
              <Td>{u.territory?.name ?? "—"}</Td>
              <Td>{u.active ? (u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : "Never") : <Badge tone="outline">Deactivated</Badge>}</Td>
              <Td right>
                <FormDialog title={`Edit ${u.name}`} triggerLabel="Edit" triggerVariant="ghost" action={saveUser} fields={fields(true)} values={{ name: u.name, email: u.email, role: u.role, vertical: u.vertical, designation: u.designation, territoryId: u.territoryId, active: u.active }} hidden={{ id: u.id }} />
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}

async function Targets({ params }: { params: Record<string, string | undefined> }) {
  const now = new Date();
  const month = parseMonthKey(params.month) ?? startOfMonth(now);
  const rows = await db().target.findMany({ where: { month } });
  const value = (metric: string, vertical: string | null = null) => rows.find((r) => r.metric === metric && r.vertical === vertical)?.value ?? null;
  const fields: FieldDef[] = [
    ...VERTICALS.map((v): FieldDef => ({ name: `t.REVENUE.${v}`, label: `Revenue – ${VERTICAL_LABEL[v]}`, type: "money" })),
    ...PLAIN_METRICS.map((m): FieldDef => ({ name: `t.${m}`, label: TARGET_METRIC_LABEL[m], type: m === "MARKETING_SPEND" ? "money" : "number" })),
  ];
  const values = Object.fromEntries([...VERTICALS.map((v) => [`t.REVENUE.${v}`, value("REVENUE", v)]), ...PLAIN_METRICS.map((m) => [`t.${m}`, value(m)])]);
  const href = (offset: number) => `/admin?tab=targets&month=${monthKey(startOfMonth(month, offset))}`;
  const show = (metric: string, n: number | null) => (n == null ? "Not set" : metric === "REVENUE" || metric === "MARKETING_SPEND" ? inrCompact(n) : num(n));

  return (
    <Card>
      <CardHeader title={`Targets for ${fmtMonth(month)}`} hint="Used on the home page, the MIS and the scorecard">
        <Link href={href(-1)} className={buttonClass("outline", "sm", "px-2")} aria-label="Previous month">
          <ChevronLeft size={16} aria-hidden />
        </Link>
        <Link href={href(1)} className={buttonClass("outline", "sm", "px-2")} aria-label="Next month">
          <ChevronRight size={16} aria-hidden />
        </Link>
        <FormDialog title={`Targets for ${fmtMonth(month)}`} description="Leave a field empty to have no target for that measure." triggerLabel="Edit targets" triggerVariant="primary" triggerIcon="pencil" action={saveTargets} fields={fields} values={values} hidden={{ month: monthKey(month) }} submitLabel="Save targets" />
      </CardHeader>
      <CardBody>
        <DetailList
          items={[
            ...VERTICALS.map((v) => ({ label: `Revenue – ${VERTICAL_LABEL[v]}`, value: <span className="num">{show("REVENUE", value("REVENUE", v))}</span> })),
            ...PLAIN_METRICS.map((m) => ({ label: TARGET_METRIC_LABEL[m], value: <span className="num">{show(m, value(m))}</span> })),
          ]}
        />
      </CardBody>
    </Card>
  );
}

async function Settings() {
  const s = await getSettings();
  const fields: FieldDef[] = [
    { name: "aPlus", label: "Class A+ from (referrals a month)", type: "number", required: true },
    { name: "a", label: "Class A from", type: "number", required: true },
    { name: "b", label: "Class B from", type: "number", required: true },
    { name: "c", label: "Class C from", type: "number", required: true },
    { name: "classWindowMonths", label: "Months averaged for the class", type: "number", required: true },
    { name: "visitMonthlyTarget", label: "Visits expected per executive a month", type: "number", required: true },
    { name: "responseHours", label: "First response target, domestic (hours)", type: "number", required: true },
    { name: "responseHoursInternational", label: "First response target, international (hours)", type: "number", required: true },
    { name: "agreementAlertDays", label: "Flag agreements this many days before they end", type: "number", required: true },
    { name: "campaignStreams", label: "Campaign streams, one per line", type: "textarea", required: true },
    { name: "budgetHeads", label: "Budget heads, one per line", type: "textarea", required: true },
  ];
  const values = { ...s.classThresholds, classWindowMonths: s.classWindowMonths, visitMonthlyTarget: s.visitMonthlyTarget, responseHours: s.responseHours, responseHoursInternational: s.responseHoursInternational, agreementAlertDays: s.agreementAlertDays, campaignStreams: s.campaignStreams.join("\n"), budgetHeads: s.budgetHeads.join("\n") };
  return (
    <Card>
      <CardHeader title="Settings" hint="Changes apply at once, everywhere">
        <FormDialog title="Settings" triggerLabel="Edit settings" triggerVariant="primary" triggerIcon="pencil" action={saveSettings} fields={fields} values={values} submitLabel="Save settings" />
      </CardHeader>
      <CardBody>
        <DetailList
          items={[
            { label: "Referral doctor classes (referrals a month)", value: `A+ from ${s.classThresholds.aPlus} · A from ${s.classThresholds.a} · B from ${s.classThresholds.b} · C from ${s.classThresholds.c}` },
            { label: "Class is averaged over", value: `${s.classWindowMonths} completed months` },
            { label: "Visits expected per executive", value: `${s.visitMonthlyTarget} a month` },
            { label: "First response target", value: `${s.responseHours} h domestic · ${s.responseHoursInternational} h international` },
            { label: "Agreement renewal alert", value: `${s.agreementAlertDays} days before the end date` },
            { label: "Campaign streams", value: s.campaignStreams.join(" · ") },
            { label: "Budget heads", value: s.budgetHeads.join(" · ") },
          ]}
        />
      </CardBody>
    </Card>
  );
}

async function Keys() {
  const keys = await db().apiKey.findMany({ orderBy: { createdAt: "desc" }, include: { createdBy: { select: { name: true } } } });
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="API keys" hint="For systems that post enquiries: the website, the WhatsApp bot, the call centre">
          <FormDialog title="New API key" description="Name it after the system that will use it." triggerLabel="New key" triggerVariant="primary" triggerIcon="key" action={createApiKey} fields={[{ name: "name", label: "Used by", required: true, placeholder: "Website enquiry form", wide: true }]} submitLabel="Create key" />
        </CardHeader>
        {keys.length === 0 ? (
          <EmptyState title="No keys yet" hint="Create one for each system, so each can be revoked on its own." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Used by</Th>
                <Th>Key</Th>
                <Th>Created</Th>
                <Th>Last used</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <Tr key={k.id}>
                  <Td className="font-semibold">{k.name}</Td>
                  <Td className="num">{k.prefix}…</Td>
                  <Td>
                    {fmtDateTime(k.createdAt)}
                    <p className="text-xs text-ink-3">{k.createdBy?.name}</p>
                  </Td>
                  <Td>{k.lastUsedAt ? fmtDateTime(k.lastUsedAt) : "Never"}</Td>
                  <Td right>
                    {k.active ? (
                      <ActionButton action={revokeApiKey.bind(null, k.id)} variant="danger" confirm="Revoke this key?">
                        Revoke
                      </ActionButton>
                    ) : (
                      <Badge tone="outline">Revoked</Badge>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Card>
        <CardHeader title="Posting an enquiry" />
        <CardBody>
          <p className="text-[13px] text-ink-2">
            Send a JSON body to <code className="rounded bg-shell px-1.5 py-0.5 text-ink">POST /api/v1/enquiries</code> with the header <code className="rounded bg-shell px-1.5 py-0.5 text-ink">Authorization: Bearer &lt;key&gt;</code>.
          </p>
          <pre className="scroll-x mt-3 rounded-xl border border-line bg-shell p-3 text-xs leading-relaxed text-ink">{`{
  "name": "Patient name",          // required
  "mobile": "+91 98xxxxxxxx",      // mobile or email is required
  "interest": "Knee replacement",  // what they asked about
  "specialty": "Orthopaedics & Spine",
  "source": "WEBSITE",             // WEBSITE, WHATSAPP, CALL_CENTRE, GOOGLE_ADS, META_ADS…
  "campaignCode": "C2611-ABC",     // attributes the enquiry to a campaign
  "city": "Kochi", "country": "India", "notes": "Prefers a morning call"
}`}</pre>
          <p className="mt-3 text-[13px] text-ink-2">The reply carries the enquiry reference. The same mobile number posted again within a day returns the existing enquiry rather than a duplicate.</p>
        </CardBody>
      </Card>
    </div>
  );
}

async function Audit({ params }: { params: Record<string, string | undefined> }) {
  const page = Math.max(1, Number(params.page) || 1);
  const q = params.q?.trim();
  const where = {
    ...(params.entity ? { entity: params.entity } : {}),
    ...(q ? { summary: { contains: q, mode: "insensitive" as const } } : {}),
  };
  const [total, rows, entities] = await Promise.all([
    db().auditLog.count({ where }),
    db().auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * 50, take: 50, include: { user: { select: { name: true } } } }),
    db().auditLog.findMany({ distinct: ["entity"], select: { entity: true }, orderBy: { entity: "asc" } }),
  ]);
  return (
    <Card>
      <FilterBar searchPlaceholder="Search what changed" filters={[{ name: "entity", label: "Record type", options: entities.map((e) => ({ value: e.entity, label: e.entity })) }]} />
      {total === 0 ? (
        <EmptyState title="Nothing recorded yet" hint="Sign-ins and every change made in the CRM are listed here." />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Who</Th>
                <Th>What</Th>
                <Th>Record</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td className="whitespace-nowrap">{fmtDateTime(r.createdAt)}</Td>
                  <Td>{r.user?.name ?? r.actor ?? "System"}</Td>
                  <Td>{r.summary}</Td>
                  <Td>
                    <Badge tone="outline">{r.entity}</Badge>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <Pagination page={page} pageSize={50} total={total} params={params} basePath="/admin" />
        </>
      )}
    </Card>
  );
}
