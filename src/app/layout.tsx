import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DAMM v2 Baskets",
  description: "Build multi-pool liquidity baskets on Meteora DAMM v2",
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
