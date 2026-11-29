import type { Metadata } from "next";

export const metadata: Metadata = { title: { default: "Referrer portal", template: "%s · Lakeshore referrer portal" } };

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-bg">{children}</div>;
}
