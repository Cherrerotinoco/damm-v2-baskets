import { PublicKey } from "@solana/web3.js";

/**
 * DAMM v2 (`cp-amm`) program. Same ID on mainnet-beta and devnet.
 * Source: https://github.com/MeteoraAg/damm-v2/tree/main/programs/cp-amm
 */
export const CP_AMM_PROGRAM_ID = new PublicKey(
  "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG",
);

/** Pool authority PDA, seeds: ["pool_authority"]. */
export const POOL_AUTHORITY = new PublicKey(
  "HLnpSz9h2S4hiLQ43rnSD9XkcUThA7B8hQMKmDaiTLcC",
);

/**
 * Bit indices of `Position.delegate_permission` (u32).
 * Mirrors `PositionDelegatePermission` in @meteora-ag/cp-amm-sdk.
 *
 * The *ToOwner variants restrict the token destination to the NFT holder's
 * token accounts. The unrestricted variants allow ANY destination -- never
 * grant those to a keeper. If both a bit and its ToOwner twin are set, the
 * unrestricted bit wins.
 */
export const PermissionBit = {
  AddLiquidity: 0,
  RemoveLiquidity: 1,
  RemoveLiquidityToOwner: 2,
  ClaimPositionFee: 3,
  ClaimPositionFeeToOwner: 4,
  ClaimReward: 5,
  ClaimRewardToOwner: 6,
  LockPosition: 7,
} as const;

/**
 * The only permission mask a keeper is ever granted.
 *
 *   AddLiquidity | RemoveLiquidityToOwner | ClaimPositionFeeToOwner | ClaimRewardToOwner
 *   = 1 | 4 | 16 | 64 = 85
 *
 * With this mask the keeper can manage the position end to end and is
 * cryptographically unable to send a single token anywhere but the owner's
 * accounts. `close_position`, `split_position` and `split_position2` reject a
 * delegate outright, so unwinding always needs the owner's signature.
 */
export const KEEPER_PERMISSION =
  (1 << PermissionBit.AddLiquidity) |
  (1 << PermissionBit.RemoveLiquidityToOwner) |
  (1 << PermissionBit.ClaimPositionFeeToOwner) |
  (1 << PermissionBit.ClaimRewardToOwner);

/** Permission bits that must never be granted to a keeper. */
export const FORBIDDEN_KEEPER_BITS = [
  PermissionBit.RemoveLiquidity,
  PermissionBit.ClaimPositionFee,
  PermissionBit.ClaimReward,
  PermissionBit.LockPosition,
] as const;

/** `CollectFeeMode` values from the cp-amm account model. */
export enum CollectFeeMode {
  BothToken = 0,
  OnlyB = 1,
  Compounding = 2,
}

/** `PoolStatus` values. */
export enum PoolStatus {
  Enable = 0,
  Disable = 1,
}

/** Q64.64 price bounds enforced by cp-amm. */
export const MIN_SQRT_PRICE = "4295048016";
export const MAX_SQRT_PRICE = "79226673521066979257578248091";

/**
 * cp-amm error codes relied on by the stage-1 trust proof. Verified against the
 * program binary in `fixtures/cp_amm.so`; see `tests/delegation.test.ts`.
 */
export const CpAmmError = {
  /** 0x17a6 - delegate_permission does not allow the attempted action. */
  InvalidPermission: { code: 6054, hex: "0x17a6" },
  /**
   * 0x17ac - a token destination is not the owner's canonical ATA. This is what
   * actually blocks a keeper from paying itself under the *ToOwner bits:
   * cp-amm requires the CANONICAL ATA of the NFT holder, not merely any token
   * account the holder happens to own. Keeper flows must always use canonical
   * ATAs or they will hit this too.
   */
  IncorrectATA: { code: 6060, hex: "0x17ac" },
  /** 0x17b6 - the SPL approve on the position NFT account used a non-zero amount. */
  DelegatedAmountNonZero: { code: 6070, hex: "0x17b6" },
} as const;

/** Anchor's own ConstraintTokenOwner, raised when a non-holder tries to close. */
export const ANCHOR_CONSTRAINT_TOKEN_OWNER = { code: 2015, hex: "0x7df" } as const;
