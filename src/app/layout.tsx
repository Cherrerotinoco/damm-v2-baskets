import type { Metadata } from "next";
import "./globals.css";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

const DESCRIPTION =
  "Build multi-pool liquidity baskets on Meteora DAMM v2. Pick the asset you " +
  "want to be denominated in, add the tokens you want exposure to, and see " +
  "exactly which pools you would be deployed into and at what share of each.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "DAMM v2 Baskets",
    template: "%s · DAMM v2 Baskets",
  },
  description: DESCRIPTION,
  applicationName: "DAMM v2 Baskets",
  keywords: [
    "Solana",
    "Meteora",
    "DAMM v2",
    "liquidity pool",
    "basket",
    "concentrated liquidity",
  ],
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "DAMM v2 Baskets",
    title: "DAMM v2 Baskets",
    description: DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "DAMM v2 Baskets",
    description: DESCRIPTION,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <header className="border-b border-white/10">
          <div className="mx-auto flex max-w-6xl items-baseline gap-3 px-6 py-4">
            <span className="text-lg font-semibold tracking-tight">Baskets</span>
            <span className="text-sm text-white/40">Meteora DAMM v2</span>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
      </body>
    </html>
  );
}
