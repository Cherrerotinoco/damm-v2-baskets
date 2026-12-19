# Open decisions and known gaps

## Unverified claims that must not ship as-is

### Full-range check per pool — NOT YET IMPLEMENTED
DAMM v2 pools carry `sqrt_min_price` and `sqrt_max_price` on the `Pool`
account, inherited from the `Config`. Most permissionless pools are created
full-range, but a pool **can** be created with concentrated bounds, and if the
price leaves them the position goes 100% one-sided and stops earning fees.

"Your position can never go out of range" is therefore true of the *user's
choices* but not automatically true of *every pool*. The Data API does not
return the sqrt bounds, so the check needs an on-chain read of the pool account
(or its config) comparing against `MIN_SQRT_PRICE` / `MAX_SQRT_PRICE`.

Until that lands, the UI says the user cannot misconfigure a range, and says a
pool may have bounds of its own. Do not strengthen that copy before the check
exists.

### Pool share uses TVL in USD
`poolShareBps` compares a USD deposit against the API's USD TVL. Good enough to
warn, not good enough to size a trade.

## Product decisions still to confirm

1. **Pooled or not.** Current design: every user owns their own position NFTs
   and deposits into their own baskets. There is no shared vault, no shares, no
   NAV, and therefore no collective investment vehicle. If baskets are ever to
   hold several users' money together, that is a different product with a
   different legal and technical footing — see the staged plan.
2. **Who pays position rent and keeper gas**, once there is more than one user.
3. **Persistence.** Baskets currently live only in the browser. A saved basket
   tied to a wallet needs a database.
4. **Default example baskets.** Agreed in principle; the curation rule for what
   qualifies is not defined.
5. **Price source for the volatile side.** Pool spot is the pool's own
   reflection at these sizes. Either show token amounts unvalued, or label the
   mark clearly.

## Constraints that are settled

- `add_liquidity` needs both tokens; DAMM v2 has no single-sided deposit.
  Entering a position requires a swap, so the owner signs deposits.
- A keeper under mask 85 cannot move tokens anywhere but the owner's canonical
  ATAs. Proved in `tests/delegation.test.ts`.
- Cross-pool rebalancing needs a swap and therefore cannot be fully automated
  under mask 85 alone.

### Token universe is truncated for deep quote assets
`poolsAgainstQuote()` requests the top 500 pools by TVL per side. For WBTC
(318 pools) that is the whole universe. For USDC it is not: the API reports
far more, so the list shown is the top ~1000 by TVL, not everything. Needs
pagination, or server-side search passed through to the API's `query`
parameter, before USDC baskets can claim completeness.

### Deposit is denominated in the quote asset, not USD
The field used to ask for a USD figure, which was a fiction: nothing checked
it against a balance and no USD ever changes hands. It now asks for an amount
of the quote asset, shows the connected wallet's balance, and offers 25/50/Max.

USD still appears, derived from the quote asset's unit price as reported by
Meteora's indexer, because pool share has to be compared against a TVL figure
that is itself in USD.

Balances are read server side through `/api/balance`, so the provider URL
(`RPC_URL`) never reaches the browser. It still needs a real provider: the
public mainnet endpoint is rate limited and will fail under traffic.

### Baskets are stored in the browser, behind an async interface
`BasketStore` (src/lib/storage/basketStore.ts) is the seam. The only
implementation today is `createLocalBasketStore`, over localStorage.

Two choices make the future swap cheap rather than invasive:

- **The interface is async** although localStorage is not. A database or API
  sits behind a network call; a synchronous interface now would mean changing
  every caller later instead of one line of wiring.
- **Every method takes `owner`**, the wallet's base58 address, because a server
  implementation will key rows by it and authorise against it.

Validation (`isStoredBasket`) lives with the interface, not with the
localStorage backend, because a server will need the same check on the way in.

What this costs today: baskets do not follow the user to another browser or
machine. Their positions do, because those are on-chain — only the grouping is
lost. Migrating later means writing a second implementation and reading both
once, not reshaping callers.

Not yet done: nothing reads or writes this store. The positions view that will
use it still needs an RPC.


### Positions come from Meteora's indexer, not from an RPC
`GET /wallets/{wallet}/open_positions` on `damm-v2.datapi.meteora.ag` returns a
wallet's open DAMM v2 positions with pool, both tokens, deposits, claimed fees
and unrealised PnL. No key, no RPC, no `getProgramAccounts`.

This was missed at first: the documentation's overview page lists only Pools
and Stats, and the Wallets section appears only in the OpenAPI document at
`/api-docs/openapi.json`. Verified live against a wallet holding two positions.

What still needs an RPC is the other question: how much of an asset sits
unspent in the wallet, ready to contribute. Meteora knows which pools a wallet
is in; it does not know its token balances.

One judgement call in the mapping: the indexer reports value, not liquidity,
so `toWalletPositions` decides what counts as held. A position counts as held
if it holds value **or** has fees still owed, so an emptied position with
unclaimed fees is not filed as a closeable leftover and the fees written off.

### Social card and icon are static PNGs, not generated at runtime
Next's `next/og` renders images on demand with satori and resvg, both WASM.
That is a poor fit for a Workers deployment: extra cold-start weight and
another runtime dependency for an image that never changes.

`src/app/opengraph-image.png` and `src/app/icon.png` are committed instead,
rendered once from HTML with Playwright (`scripts/` was not kept; the source
markup lives in this file's history). Regenerating means re-rendering at
1200x630 and 512x512.

They carry no live figures on purpose. An earlier draft put the current token
count on the card; a number baked into a PNG is wrong a month later.

### SEO is checked as served, not as configured
`tests/browser/seo.test.ts` fetches `/robots.txt`, `/sitemap.xml`, `/icon.png`
and the `og:image` the document actually points at. Asserting the `metadata`
object is not the same thing: `twitter:card: summary_large_image` with no
image behind it passes any object check and still renders an imageless card.

The suite builds with `NEXT_PUBLIC_SITE_URL` set, because `NEXT_PUBLIC_` values
are inlined at build time and the canonical/sitemap checks are meaningless
against the localhost fallback.

### Opening positions: what is built and what is blocked
`allocate()` splits a deposit across a basket's legs and earmarks the half of
each that must be swapped into the paired token. Pure, integer-only, tested on
its own, deliberately away from wallets and transactions, because this is the
arithmetic that decides where someone's money goes.

`DeploymentPlan` shows the result before anything is signed, including the
fact that half the deposit stops being the quote asset. It renders no action
button: a control that looks live and does nothing is worse than none.

**Blocked on an RPC.** Building the transactions needs each pool's on-chain
state — `sqrt_price`, `sqrt_min_price`, `sqrt_max_price`, `liquidity` — which
`getDepositQuote` requires and which the Data API does not expose; it returns
current price and reserves only. Sending also needs a blockhash and
simulation. None of that is reachable without a provider endpoint.

Rounding decisions worth keeping:
- Shares are floored and the remainder goes to the **largest** leg. Dust on a
  1% leg is proportionally large; on the biggest leg it is noise.
- The swap half rounds **down**, so the kept side is never short.
- The sum of the parts can never exceed the deposit. Over-allocating means a
  transaction that fails after earlier ones have already spent money.

### Performance figures are backward-looking only
`analyseBasket` reports deposited, current value, net result, fees claimed and
fees still owed, plus each leg's actual share against its target. There is no
APR, no APY and no annualisation, and a test asserts none appears in the
rendered output. Fees earned to date are a fact; a rate extrapolated from them
is a forecast, and this product does not forecast.

Two signals are surfaced rather than smoothed over:

- **Cost-basis coverage.** The indexer reports `complete`, `partial` or
  `unavailable` per position. Anything but complete means the PnL it reports
  is off by an unknown amount, so the basket's figures are labelled unreliable.
  A number that looks precise and is not is worse than no number.
- **Locked value.** Value that cannot be withdrawn cannot be rebalanced, so a
  drift figure covering it would suggest a correction nobody can make. The
  share that is stuck is stated next to the drift.

Drift is signed and the worst leg is chosen by absolute value: a leg that has
fallen to half its target matters as much as one that has doubled, and
looking only at overweight legs points at the wrong one.

### The OHLCV endpoint caps at 100 candles, and fails silently past it
`GET /pools/{address}/ohlcv` returns an **empty array**, not a truncated
series and not an error, when the requested window exceeds 100 candles.
Verified live: 99 days of `24h` candles returns 100 points, 100 days returns
none. Without explicit `start_time`/`end_time` it returns only 10 points.
Accepted timeframes are `5m`, `1h`, `4h`, `12h`, `24h`; `15m` and `7d` return
a non-JSON error body.

`chartWindow()` therefore picks the interval from the span rather than the
other way round. A naive client asks for a year of daily candles and renders
"no price history" for a pool with eighteen months of it.

The practical consequence, stated in the UI rather than hidden: a position
opened more than about 100 days ago cannot have its opening marked, because
the data does not reach back that far. The chart says so instead of drawing
the marker at the left edge as though that were when it happened.

### The chart plots pool price, not position value
It is labelled "price", never "performance". An LP's value does not track the
pair price one-for-one — that gap is divergence loss — and there is no
endpoint for a position's historical value, so charting one would mean
inventing it.

Built following the dataviz skill: single series so no categorical palette,
series colour `#2563eb` validated against the white surface (the brand
`#405189` fails the chroma floor and reads grey as a data mark), direct value
labels instead of a y-axis, a crosshair on hover, and a table view behind
"Show the numbers" so the figures are not only a picture.

Looking at the rendered output caught what the tests did not: the first
version had no value anywhere, so the reader saw a shape with no scale.

### Basket charts are small multiples, not one chart with every line
Four lines need a four-slot categorical palette, and the validated fourth slot
puts yellow beside orange: under `--pairs all` they sit at ΔE 12.4, below the
15 floor where full-colour readers can still separate them. On a shared chart
every pair is visually adjacent, so all-pairs is the standard that applies,
and the guidance is to facet rather than cut series.

So one panel per market, every panel on one y-scale indexed to 100 at the
window's start. Prices in different quote assets are not comparable; relative
movement is. The 100 baseline is always inside the domain — without it two
charts that both rose look like two that both fell.

### Market cap is the price curve in different units, and says so
There is no historical supply in any free source, so market cap is today's
reported figure scaled by the price ratio. Holding supply constant makes it
price times a constant: **the shape is identical**. It is worth offering
because "$1.5M" reads where "0.0000342 WBTC" does not, but the panel states
that it reveals nothing the price chart does not.

That used to carry a second assumption — that the quote asset held its dollar
value — because Meteora's candles are priced in the pool's quote asset.
Charts now use GeckoTerminal's dollar-denominated candles, so only the supply
assumption remains.


### Chart data comes from GeckoTerminal, not Meteora
Measured against both live APIs:

| | Meteora | GeckoTerminal |
| --- | --- | --- |
| Currency | the pool's quote asset | **US dollars** |
| Depth | 100 candles, empty array past it | up to 1000, whatever exists below |
| Key | none | none |
| Rate limit | 10/second | ~30/minute, then 429 |

Dollars matter more than they sound: a WBTC-quoted token charted in WBTC has
BTC's movement baked into it, so a token that held its dollar value looks
like it fell when BTC rose.

The tighter rate limit is why every call is cached server-side and the
browser never touches GeckoTerminal directly. Charts stay behind an explicit
toggle for the same reason.

Two mapping details the tests pin down, because both fail silently: rows are
positional (`[t, o, h, l, c, v]`, so a mis-indexed close plots the low) and
arrive newest-first (a chart drawn in that order runs backwards).

`market_cap_usd` is null for tokens with no circulating figure; `fdv_usd` is
the fallback and the response flags which one it gave, since the two differ
for anything vesting.

Meteora's OHLCV client and its 100-candle window logic are still in the tree
(`lib/chartWindow.ts`) and still tested; nothing calls them now.
