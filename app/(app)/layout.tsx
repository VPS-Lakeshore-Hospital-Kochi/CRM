import { signOut } from "@/actions/auth";
import { AppShell } from "@/components/shell/app-shell";
import { requireUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { ROLE_LABEL } from "@/lib/labels";
import { NAV } from "@/lib/nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const nav = NAV.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.needs || can(user.role, item.needs)),
  })).filter((group) => group.items.length > 0);
  const demo = (await db().setting.findUnique({ where: { key: "demoData" } }))?.value === true;

  return (
    <AppShell nav={nav} user={{ name: user.name, roleLabel: user.designation ?? ROLE_LABEL[user.role] }} demo={demo} signOut={signOut}>
      {children}
    </AppShell>
  );
}
