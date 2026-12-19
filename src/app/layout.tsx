import type { Metadata } from "next";
import Link from "next/link";
import { WalletProvider } from "@/components/wallet/WalletProvider";
import { ConnectWallet } from "@/components/wallet/ConnectWallet";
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
        <WalletProvider>
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:text-ink focus:outline focus:outline-2 focus:outline-brand"
        >
          Skip to content
        </a>

        <div className="flex min-h-screen">
          <nav
            aria-label="Sections"
            className="hidden w-56 shrink-0 flex-col border-r border-line bg-surface lg:flex"
          >
            <div className="border-b border-line px-5 py-4">
              <Link
                href="/"
                className="text-base font-semibold tracking-tight text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                Baskets
              </Link>
              <p className="mt-0.5 text-xs text-muted">Meteora DAMM v2</p>
            </div>
            <ul className="space-y-1 p-3 text-sm">
              <li>
                <Link
                  href="/"
                  className="block rounded-md px-3 py-2 font-medium text-muted hover:bg-brand-soft hover:text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  Build a basket
                </Link>
              </li>
              <li>
                <Link
                  href="/positions"
                  className="block rounded-md px-3 py-2 font-medium text-muted hover:bg-brand-soft hover:text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  Your positions
                </Link>
              </li>
            </ul>
          </nav>

          <div className="flex min-w-0 flex-1 flex-col">
            <header className="border-b border-line bg-surface">
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 lg:px-8">
                <Link
                  href="/"
                  className="text-base font-semibold tracking-tight text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand lg:hidden"
                >
                  Baskets
                </Link>
                <div className="flex items-center gap-4">
                  <p className="hidden text-xs uppercase tracking-wide text-muted sm:block">
                    Solana · Meteora DAMM v2
                  </p>
                  <ConnectWallet />
                </div>
              </div>
            </header>

            <main id="content" className="flex-1 px-5 py-6 lg:px-8 lg:py-8">
              {children}
            </main>
          </div>
        </div>
        </WalletProvider>
      </body>
    </html>
  );
}
