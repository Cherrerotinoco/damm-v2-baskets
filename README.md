# damm-v2-baskets

A non-custodial manager for **multi-pool LP baskets** on [Meteora DAMM v2](https://docs.meteora.ag/developer-guides/damm-v2).

You pick a quote asset (WBTC, cbBTC, SOL, USDC, …), pick several pools quoted
against it, give each a target weight, and manage the whole thing as one
product — while the positions stay in your wallet and a keeper handles the
maintenance it is cryptographically unable to abuse.

> This is infrastructure for managing liquidity exposure. It does not promise
> yield, does not promise you end up with more of your quote asset, and does
> not protect against loss. Results depend on price, volume, fees, position
> composition, costs and the risks of each pool.

## Why there is no on-chain program

DAMM v2 positions are Token-2022 NFTs whose `Position` account carries a
`delegate_permission` bitmask. The owner can delegate narrow, specific powers
to a keeper, and `cp-amm` enforces the limits itself. So the non-custodial
guarantee comes from Meteora's program, not from a vault we would have to write
and audit.

The keeper is granted exactly:

```
AddLiquidity | RemoveLiquidityToOwner | ClaimPositionFeeToOwner | ClaimRewardToOwner  =  85
```

With that mask it can run a position end to end and **cannot send a single
token anywhere but the owner's canonical ATAs**. `close_position`,
`split_position` and `split_position2` reject a delegate outright, so unwinding
always needs the owner's signature.

## The portal

A Next.js app where you build a basket by **picking tokens, not pools**.

```bash
pnpm install
pnpm dev     # http://localhost:3000
```

Choose what the basket is denominated in (WBTC, cbBTC, SOL, USDC), then search
and add tokens. The search is scoped to tokens that already have a DAMM v2 pool
against that asset, resolved live from Meteora's Data API, so you can never
build a basket that cannot be deployed. For WBTC that is currently 157 tokens.

For each leg the builder shows pool TVL, 24h volume, and the share of the pool
your allocation would represent, flagging anything at or above 20% — at that
size you are the market. Unverified tokens, live freeze authorities, thin pools
and zero-volume pools are labelled, never hidden.

There are no price ranges to set. In DAMM v2 the range is a property of the
pool, not of your position, so an inexperienced LP cannot misconfigure one.
A pool may still carry bounds of its own; see `docs/decisions.md` for the
full-range check that is specified but not yet implemented.

## Stage 1 — the trust proof

`tests/delegation.test.ts` proves the claim above against the real program
binary (`fixtures/cp_amm.so`) under LiteSVM. Nine tests, no devnet, no
airdrops, runs in ~2s:

```bash
pnpm install
pnpm test
```

The negative cases are the point, and each asserts the **exact** on-chain
rejection, not merely that something failed:

| Attempt by the keeper | Rejected with |
| --- | --- |
| Remove liquidity to its own accounts | `IncorrectATA` (6054 → `0x17ac`), `utils/token.rs:331` |
| Claim fees to its own accounts | `IncorrectATA` (`0x17ac`) |
| Close the position | Anchor `ConstraintTokenOwner` (`0x7df`) |
| Anything, after the owner revokes | `InvalidPermission` (6054 → `0x17a6`), `state/position.rs:583` |

A finding worth knowing: `IncorrectATA` means cp-amm requires the owner's
**canonical ATA**, not merely any token account the owner happens to control.
Keeper flows must use canonical ATAs or they hit the same error.

## What the keeper can and cannot automate

`add_liquidity` needs **both** tokens, and DAMM v2 has no single-sided deposit
(unlike DLMM). A delegate's signature gives it no spending authority over the
owner's ATAs. Therefore:

| Operation | Who signs |
| --- | --- |
| Open a position, deploy capital, top up | **The owner** (swap + `create_position` + `add_liquidity`) |
| Harvest fees to the owner | Keeper, automatic |
| Adjust liquidity inside an already-open pool | Keeper, automatic |
| **Rebalance across different pools** | **The owner** — it needs a swap |
| Close a position | **The owner**, always |

Cross-pool rebalancing cannot be fully automated under mask 85 alone. The
honest UI for it is a one-click transaction the owner signs, not a background
job. Full automation needs an SPL `approve` with a bounded amount on the quote
ATA — an on-chain spending cap — and that is deliberately out of scope until
the manual flow works.

## Layout

```
src/app/                  Next.js portal (builder UI + API routes)
src/components/           BasketBuilder
src/lib/meteora.ts        DAMM v2 Data API client
src/lib/basket.ts         token universe, basket model, exposure maths
src/lib/quoteAssets.ts    the assets a basket can be denominated in
src/config/constants.ts   program IDs, permission bits, verified error codes
src/lib/permissions.ts    keeper permission audit (refuse to act on a wrong mask)
src/lib/delegated.ts      keeper-signed instruction builders
src/lib/market.ts         market eligibility: quote side, fee mode, pool share
src/lib/valuation.ts      position valuation, ported from the on-chain math
tests/delegation.test.ts  stage 1 trust proof
fixtures/cp_amm.so        the DAMM v2 program binary the tests run against
docs/                     architecture and open decisions
```

`src/lib/delegated.ts` exists because `CpAmm.removeLiquidity()` derives the
destination token accounts from the same `owner` parameter it passes as
`signer`. For a keeper paying out to the owner those are two different keys, so
that helper cannot express the call and we build the instruction directly.

## Scale, stated plainly

The BTC-quoted pools this was designed around hold roughly $20k–$200k of
liquidity each. An allocation of $50k across three of them makes you 20–25% of
each pool: your entry moves the price, your exit pays for it, and the pool's
spot price is largely your own reflection. `poolShareBps()` exists to surface
that before an allocation is confirmed. Size the product accordingly.

## Licence and attribution

`tests/helpers/vendor/` and `fixtures/cp_amm.so` come from
[MeteoraAg/damm-v2-sdk](https://github.com/MeteoraAg/damm-v2-sdk) (MIT). See
`tests/helpers/vendor/NOTICE.md`.
