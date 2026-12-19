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

Open: `useTokenBalance` reads from `NEXT_PUBLIC_RPC_URL`, defaulting to the
public mainnet endpoint. That default is rate limited and will fail under any
real traffic. It needs a provider before this ships.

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
