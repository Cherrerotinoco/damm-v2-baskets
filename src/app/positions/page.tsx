import type { Metadata } from "next";
import { PositionsView } from "@/components/PositionsView";

export const metadata: Metadata = {
  title: "Your positions",
  description:
    "Your open Meteora DAMM v2 positions, grouped by the baskets you built, " +
    "with everything else listed so you can group it.",
  alternates: { canonical: "/positions" },
};

export default function PositionsPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-sm font-semibold uppercase tracking-wide text-ink">
          Your positions
        </h1>
        <nav aria-label="Breadcrumb">
          <ol className="flex items-center gap-2 text-xs text-muted">
            <li>Baskets</li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="text-ink">
              Positions
            </li>
          </ol>
        </nav>
      </div>

      <div className="rounded-card border border-line bg-surface p-5">
        <p className="max-w-3xl text-sm leading-relaxed text-muted">
          Read straight from Meteora, for the wallet you have connected. These
          positions are yours; this page only groups them. Anything you opened
          before or outside this tool shows up here too, and can be turned into
          a basket.
        </p>
      </div>

      <PositionsView />
    </div>
  );
}
