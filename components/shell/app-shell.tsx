"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  BarChart3,
  Building2,
  CalendarCheck,
  FileText,
  Handshake,
  Home,
  Inbox,
  LogOut,
  Megaphone,
  Menu,
  Repeat,
  Search,
  Send,
  Settings,
  Smile,
  Stethoscope,
  Ticket,
  Users,
  X,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/components/ui/cn";
import type { NavGroup } from "@/lib/nav";

const ICONS: Record<string, typeof Home> = {
  home: Home,
  inbox: Inbox,
  users: Users,
  stethoscope: Stethoscope,
  repeat: Repeat,
  building: Building2,
  handshake: Handshake,
  file: FileText,
  calendar: CalendarCheck,
  megaphone: Megaphone,
  ticket: Ticket,
  send: Send,
  smile: Smile,
  chart: BarChart3,
  settings: Settings,
};

/**
 * Navy sidebar, white working area. On a phone the sidebar becomes a drawer behind a menu
 * button, and the search field moves under the top bar.
 */
export function AppShell({
  nav,
  user,
  demo,
  signOut,
  children,
}: {
  nav: NavGroup[];
  user: { name: string; roleLabel: string };
  demo: boolean;
  signOut: () => Promise<void>;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [drawer, setDrawer] = useState(false);
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

  const sidebar = (
    <div className="flex h-full flex-col bg-navy text-white">
      <div className="flex h-16 shrink-0 items-center justify-between px-5">
        <Link href="/" className="flex items-center gap-2.5" onClick={() => setDrawer(false)}>
          <Image src="/brand/logo-reversed.png" alt="VPS Lakeshore" width={690} height={215} priority className="h-9 w-auto" />
          <span className="border-l border-white/25 pl-2.5 text-[13px] font-semibold tracking-wide">CRM</span>
        </Link>
        <button type="button" className="rounded-full p-2 hover:bg-white/10 lg:hidden" aria-label="Close menu" onClick={() => setDrawer(false)}>
          <X size={18} aria-hidden />
        </button>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Main">
        {nav.map((group, index) => (
          <div key={group.title ?? index} className={index > 0 ? "mt-5" : "mt-1"}>
            {group.title && <p className="px-3 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/55">{group.title}</p>}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = ICONS[item.icon] ?? Home;
                const active = isActive(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setDrawer(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-10 items-center gap-3 rounded-full px-3 text-[13.5px] transition-colors",
                        active ? "bg-white font-semibold text-navy" : "text-white/85 hover:bg-white/10 hover:text-white",
                      )}
                    >
                      <Icon size={17} aria-hidden className={active ? "text-blue" : undefined} />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="shrink-0 border-t border-white/12 p-3">
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          <Link href="/account" onClick={() => setDrawer(false)} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-full hover:bg-white/10" title="My account">
            <Avatar name={user.name} size={32} className="bg-white/15 text-white" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold">{user.name}</span>
              <span className="block truncate text-[11.5px] text-white/65">{user.roleLabel}</span>
            </span>
          </Link>
          <form action={signOut}>
            <button type="submit" className="rounded-full p-2 text-white/80 hover:bg-white/10 hover:text-white" aria-label="Sign out" title="Sign out">
              <LogOut size={16} aria-hidden />
            </button>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh lg:pl-60">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 lg:block">{sidebar}</aside>

      {drawer && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <button type="button" className="absolute inset-0 bg-navy-deep/50" aria-label="Close menu" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 w-[min(18rem,85vw)] shadow-pop">{sidebar}</div>
        </div>
      )}

      <header className="no-print sticky top-0 z-20 border-b border-line bg-card">
        <div className="flex h-14 items-center gap-3 px-4 lg:px-8">
          <button type="button" className="-ml-2 rounded-full p-2 text-navy hover:bg-shell lg:hidden" aria-label="Open menu" onClick={() => setDrawer(true)}>
            <Menu size={20} aria-hidden />
          </button>
          <Link href="/" className="lg:hidden">
            <Image src="/brand/logo.png" alt="VPS Lakeshore" width={466} height={142} className="h-7 w-auto" />
          </Link>
          <form action="/search" role="search" className="relative ml-auto w-full max-w-md max-lg:hidden lg:ml-0">
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
            <input
              name="q"
              type="search"
              placeholder="Search people, doctors, accounts, enquiries…"
              aria-label="Search the CRM"
              className="h-9 w-full rounded-full border border-line bg-bg pl-10 pr-4 text-[13.5px] placeholder:text-ink-3 focus:border-blue focus:bg-card"
            />
          </form>
          <Link href="/search" className="ml-auto rounded-full p-2 text-navy hover:bg-shell lg:hidden" aria-label="Search">
            <Search size={19} aria-hidden />
          </Link>
          {demo && (
            <span className="hidden rounded-full bg-warn-bg px-3 py-1 text-xs font-semibold text-warn sm:inline lg:ml-auto">
              Demo data — fictional people and organisations
            </span>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] px-4 py-5 lg:px-8 lg:py-7">{children}</main>
    </div>
  );
}
