# Vendored test helpers

The files in this directory are copied verbatim (with import paths adjusted to
the published package) from the DAMM v2 TypeScript SDK test suite:

  https://github.com/MeteoraAg/damm-v2-sdk/tree/main/tests/helpers

They are MIT licensed, Copyright (c) 2026 Meteora. The full licence text is in
`LICENSE-meteora`. They are vendored rather than reimplemented so our LiteSVM
harness behaves identically to Meteora's own, which is what makes the negative
tests in `tests/delegation.test.ts` meaningful evidence.

`fixtures/cp_amm.so` comes from the same repository (`tests/fixtures/cp_amm.so`)
and is the compiled DAMM v2 program the suite runs against.

## Local modifications

Kept to the minimum, and listed in full:

1. Import paths repointed from the SDK's own `src/` tree to the published
   `@meteora-ag/cp-amm-sdk` package.
2. `setup.ts`: `extensions?: ExtensionType[]` became
   `extensions: ExtensionType[] = []` so the file passes under this project's
   `strict` TypeScript settings. Behaviour is unchanged.
