import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Lakeshore CRM", template: "%s · Lakeshore CRM" },
  description: "Business development and marketing CRM for VPS Lakeshore Hospital",
  robots: { index: false, follow: false },
  icons: { icon: { url: "/brand/favicon.png", type: "image/png", sizes: "64x64" } },
};

export const viewport: Viewport = {
  themeColor: "#001E5F",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
