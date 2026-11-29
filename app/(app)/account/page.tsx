import type { Metadata } from "next";
import { changeOwnPassword } from "@/actions/account";
import { Card, CardBody, CardHeader, DetailList } from "@/components/ui/card";
import { FormDialog } from "@/components/ui/form-dialog";
import { PageHeader } from "@/components/ui/page-header";
import { capabilitiesOf } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { fmtDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { ROLE_LABEL, VERTICAL_LABEL } from "@/lib/labels";

export const metadata: Metadata = { title: "My account" };

const CAN: Record<string, string> = {
  "enquiries.write": "Work enquiries and patients",
  "network.write": "Edit doctors and accounts, log visits",
  "tieups.write": "Work tie-ups",
  "agreements.write": "Record and renew agreements",
  "campaigns.write": "Plan campaigns and export outreach lists",
  "events.write": "Plan events",
  "reports.view": "See reports",
  "targets.write": "Set targets",
  admin: "Administer the CRM",
};

export default async function AccountPage() {
  const user = await requireUser();
  const record = await db().user.findUnique({ where: { id: user.id }, include: { territory: { select: { name: true } }, sessions: { where: { expiresAt: { gt: new Date() } }, select: { id: true } } } });
  const abilities = capabilitiesOf(user.role);

  return (
    <>
      <PageHeader kicker="My account" title={user.name} sub={user.designation ?? ROLE_LABEL[user.role]} />
      <div className="grid max-w-4xl gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="About" />
          <CardBody>
            <DetailList
              items={[
                { label: "Email", value: user.email },
                { label: "Role", value: ROLE_LABEL[user.role] },
                { label: "Vertical", value: user.vertical ? VERTICAL_LABEL[user.vertical] : "—" },
                { label: "HQ", value: record?.territory?.name },
                { label: "Last signed in", value: fmtDateTime(record?.lastLoginAt) },
                { label: "Signed in on", value: `${record?.sessions.length ?? 1} ${record?.sessions.length === 1 ? "device" : "devices"}` },
              ]}
            />
            <p className="mt-4 text-xs text-ink-3">To change any of these, ask an administrator.</p>
          </CardBody>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Password" hint="Changing it signs you out on your other devices" />
            <CardBody>
              <FormDialog
                title="Change my password"
                triggerLabel="Change password"
                triggerVariant="primary"
                triggerSize="md"
                triggerIcon="key"
                action={changeOwnPassword}
                fields={[
                  { name: "current", label: "Current password", type: "password", required: true, wide: true },
                  { name: "next", label: "New password", type: "password", required: true, hint: "At least 10 characters." },
                  { name: "again", label: "New password again", type: "password", required: true },
                ]}
                submitLabel="Change password"
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="What I can do" />
            <CardBody>
              {abilities.length === 0 ? (
                <p className="text-[13px] text-ink-2">Read everything.</p>
              ) : (
                <ul className="list-disc space-y-1 pl-5 text-[13.5px] text-ink">
                  <li>Read every record</li>
                  {abilities.map((a) => (
                    <li key={a}>{CAN[a]}</li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
