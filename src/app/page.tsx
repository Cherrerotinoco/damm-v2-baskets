import { BasketBuilder } from "@/components/BasketBuilder";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // ?basket=<id> opens a saved basket for editing. The id is only a lookup
  // key for the browser's own store, so nothing is trusted from it.
  const raw = (await searchParams).basket;
  const basketId = typeof raw === "string" ? raw : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-sm font-semibold uppercase tracking-wide text-ink">
          Build a basket
        </h1>
        <nav aria-label="Breadcrumb">
          <ol className="flex items-center gap-2 text-xs text-muted">
            <li>Baskets</li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="text-ink">
              Builder
            </li>
          </ol>
        </nav>
      </div>

      <div className="rounded-card border border-line bg-surface p-5">
        <p className="max-w-3xl text-sm leading-relaxed text-muted">
          Pick the asset you want to be denominated in, then add the tokens you
          want exposure to. Only tokens that already have a DAMM v2 pool against
          your chosen asset can be added, so every basket you build is one that
          can actually be deployed.
        </p>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-caution">
          This tool manages liquidity exposure. It does not promise yield, does
          not promise you end up with more of your quote asset, and does not
          protect against loss.
        </p>
      </div>

      <BasketBuilder basketId={basketId} />
    </div>
  );
}
