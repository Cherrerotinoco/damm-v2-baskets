import { BasketBuilder } from "@/components/BasketBuilder";

export default function Home() {
  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Build a basket</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-white/60">
          Pick the asset you want to be denominated in, then add the tokens you
          want exposure to. Only tokens that already have a DAMM v2 pool against
          your chosen asset can be added, so every basket you build is one that
          can actually be deployed.
        </p>
        <p className="max-w-3xl text-sm leading-relaxed text-amber-200/70">
          This tool manages liquidity exposure. It does not promise yield, does
          not promise you end up with more of your quote asset, and does not
          protect against loss.
        </p>
      </section>
      <BasketBuilder />
    </div>
  );
}
