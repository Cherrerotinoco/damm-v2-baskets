# Working rules for this repository

## Test-driven development is mandatory

Every behavioural change follows red → green → commit:

1. **Write the failing test first.** Run it and *see it fail*, with the failure
   message you expected. A test that passes before the change tests nothing.
2. **Make it pass** with the smallest change that does so.
3. **Run the whole suite** (`pnpm test`) before committing, not just the project
   you touched.

If a test fails for a reason you did not predict, the test is suspect too —
read the actual failure before changing production code. A test suite that goes
green because the assertions were loosened is worse than no suite.

Never commit with a failing or skipped test. If something genuinely cannot be
tested, say so in `docs/decisions.md` with the reason.

## The test projects

`pnpm test` runs three Vitest projects; `pnpm test:browser` runs a fourth.

| Project | Command | What it covers |
| --- | --- | --- |
| `unit` | `pnpm test:unit` | Pure logic. No DOM, no network, no chain. |
| `ui` | `pnpm test:ui` | Rendered markup, accessibility, metadata, behaviour. jsdom. |
| `chain` | `pnpm test:chain` | On-chain behaviour against the real `cp-amm` binary under LiteSVM. |
| `browser` | `pnpm test:browser` | Geometry, overflow, touch targets, colour contrast. Builds, then drives Chromium. |

`pnpm test:all` runs everything. The browser project needs Chromium; set
`PLAYWRIGHT_CHROMIUM_PATH` when it is not where Playwright installed it.

## Frontend rules enforced by tests

These are asserted in `tests/ui/`, so breaking one fails the build:

- **Axe must be clean.** `expectNoAxeViolations` runs on the initial render and
  on the populated state. Only skip a rule with a written reason, and only for
  rules jsdom genuinely cannot evaluate (geometry, contrast).
- **Every control has an accessible name that identifies its subject.** Not
  "Add" but "ETCHY — ETCHY-WBTC". Not "weight" but "ETCHY weight".
- **State is never conveyed by colour alone.** Selection is `aria-checked`.
- **Dynamic content is announced.** The result count is `role="status"`; risk
  warnings are `role="alert"`.
- **Metadata stays complete.** openGraph, twitter, canonical, robots,
  metadataBase. A test also fails the build if the metadata ever advertises
  yield, APY or profit — this product does not promise returns, and that rule
  is enforced, not just documented.

Contrast and touch-target size are covered by the `browser` project, not the
jsdom one. Colours are composited through a canvas before measuring, because
Tailwind emits `oklab()` and naive RGB maths gets it wrong.

## Honesty rules for UI copy

Risk signals are labelled, never hidden: unverified tokens, live freeze
authorities, thin pools, zero-volume pools, and the share of a pool an
allocation represents. Do not soften a warning to make a basket look better,
and do not state a property of a pool the code has not actually checked.

## What this product is

An aggregation layer, not a custodian. Positions are opened from the user's own
wallet, in pools that already exist, and are visible on Meteora like any other.
Nothing is pooled between users, there are no shares and there is no vault.

Two words that must not be used loosely:

- We open **positions**. We do not create **pools**. Creating a pool means
  setting its initial price and being its only LP; joining one means supplying
  liquidity next to everyone else's. Never let UI copy blur the two.
- Every leg links out to its pool on Meteora. That link is the evidence the
  product holds nothing, so it is a feature, not decoration.
