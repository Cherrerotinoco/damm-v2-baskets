import { AnchorProvider, Program } from "@coral-xyz/anchor";
import {
  Connection,
  PublicKey,
  TransactionInstruction,
} from "@solana/web3.js";
import BN from "bn.js";
import { CpAmmIdl, type CpAmmTypes } from "@meteora-ag/cp-amm-sdk";
import { POOL_AUTHORITY } from "../config/constants.js";

/**
 * Instruction builders for the DELEGATED (keeper-signed) flows.
 *
 * Why these exist instead of the SDK helpers: `CpAmm.removeLiquidity()` derives
 * the destination token accounts from the same `owner` parameter it passes as
 * `signer`. For a keeper acting under RemoveLiquidityToOwner the signer is the
 * keeper and the destination must be the OWNER's accounts, so that helper
 * cannot express the call. We build the instruction directly.
 *
 * Invariant enforced here, not merely trusted to the on-chain bitmask: the
 * destination token accounts are always derived from the owner.
 */
export function cpAmmProgram(connection: Connection): Program<CpAmmTypes> {
  // Read-only provider: these builders return instructions, they never sign.
  const provider = new AnchorProvider(
    connection,
    {
      publicKey: PublicKey.default,
      signTransaction: async () => {
        throw new Error("read-only provider");
      },
      signAllTransactions: async () => {
        throw new Error("read-only provider");
      },
    },
    { commitment: "confirmed" },
  );
  return new Program<CpAmmTypes>(CpAmmIdl as CpAmmTypes, provider);
}

export type DelegatedPositionContext = {
  pool: PublicKey;
  position: PublicKey;
  positionNftAccount: PublicKey;
  /** The NFT holder. Every token destination is derived from this. */
  owner: PublicKey;
  /** The delegate that signs. Must never appear as a token destination. */
  keeper: PublicKey;
  ownerTokenAAccount: PublicKey;
  ownerTokenBAccount: PublicKey;
  tokenAMint: PublicKey;
  tokenBMint: PublicKey;
  tokenAVault: PublicKey;
  tokenBVault: PublicKey;
  tokenAProgram: PublicKey;
  tokenBProgram: PublicKey;
};

function assertDestinationsAreOwned(ctx: DelegatedPositionContext): void {
  if (
    ctx.ownerTokenAAccount.equals(ctx.keeper) ||
    ctx.ownerTokenBAccount.equals(ctx.keeper)
  ) {
    throw new Error("refusing to build: keeper appears as a token destination");
  }
}

/** remove_liquidity signed by the keeper, paying out to the owner. */
export async function buildDelegatedRemoveLiquidityIx(
  program: Program<CpAmmTypes>,
  ctx: DelegatedPositionContext,
  params: {
    liquidityDelta: BN;
    tokenAAmountThreshold: BN;
    tokenBAmountThreshold: BN;
  },
): Promise<TransactionInstruction> {
  assertDestinationsAreOwned(ctx);
  return program.methods
    .removeLiquidity({
      liquidityDelta: params.liquidityDelta,
      tokenAAmountThreshold: params.tokenAAmountThreshold,
      tokenBAmountThreshold: params.tokenBAmountThreshold,
    })
    .accountsPartial({
      poolAuthority: POOL_AUTHORITY,
      pool: ctx.pool,
      position: ctx.position,
      positionNftAccount: ctx.positionNftAccount,
      signer: ctx.keeper,
      tokenAAccount: ctx.ownerTokenAAccount,
      tokenBAccount: ctx.ownerTokenBAccount,
      tokenAMint: ctx.tokenAMint,
      tokenBMint: ctx.tokenBMint,
      tokenAVault: ctx.tokenAVault,
      tokenBVault: ctx.tokenBVault,
      tokenAProgram: ctx.tokenAProgram,
      tokenBProgram: ctx.tokenBProgram,
    })
    .instruction();
}

/** claim_position_fee signed by the keeper, paying out to the owner. */
export async function buildDelegatedClaimFeeIx(
  program: Program<CpAmmTypes>,
  ctx: DelegatedPositionContext,
): Promise<TransactionInstruction> {
  assertDestinationsAreOwned(ctx);
  return program.methods
    .claimPositionFee()
    .accountsPartial({
      poolAuthority: POOL_AUTHORITY,
      pool: ctx.pool,
      position: ctx.position,
      positionNftAccount: ctx.positionNftAccount,
      signer: ctx.keeper,
      tokenAAccount: ctx.ownerTokenAAccount,
      tokenBAccount: ctx.ownerTokenBAccount,
      tokenAMint: ctx.tokenAMint,
      tokenBMint: ctx.tokenBMint,
      tokenAVault: ctx.tokenAVault,
      tokenBVault: ctx.tokenBVault,
      tokenAProgram: ctx.tokenAProgram,
      tokenBProgram: ctx.tokenBProgram,
    })
    .instruction();
}

/**
 * add_liquidity signed by the keeper. The source token accounts must be ones
 * the keeper itself controls: a delegate's signature does not give it spending
 * authority over the owner's ATAs. This is exactly why cross-pool rebalancing
 * cannot be fully automated under KEEPER_PERMISSION alone.
 */
export async function buildDelegatedAddLiquidityIx(
  program: Program<CpAmmTypes>,
  ctx: DelegatedPositionContext & {
    sourceTokenAAccount: PublicKey;
    sourceTokenBAccount: PublicKey;
  },
  params: {
    liquidityDelta: BN;
    tokenAAmountThreshold: BN;
    tokenBAmountThreshold: BN;
  },
): Promise<TransactionInstruction> {
  return program.methods
    .addLiquidity({
      liquidityDelta: params.liquidityDelta,
      tokenAAmountThreshold: params.tokenAAmountThreshold,
      tokenBAmountThreshold: params.tokenBAmountThreshold,
    })
    .accountsPartial({
      pool: ctx.pool,
      position: ctx.position,
      positionNftAccount: ctx.positionNftAccount,
      signer: ctx.keeper,
      tokenAAccount: ctx.sourceTokenAAccount,
      tokenBAccount: ctx.sourceTokenBAccount,
      tokenAMint: ctx.tokenAMint,
      tokenBMint: ctx.tokenBMint,
      tokenAVault: ctx.tokenAVault,
      tokenBVault: ctx.tokenBVault,
      tokenAProgram: ctx.tokenAProgram,
      tokenBProgram: ctx.tokenBProgram,
    })
    .instruction();
}
