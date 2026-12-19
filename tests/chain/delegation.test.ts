/**
 * Stage 1 -- proof of the trust model.
 *
 * The whole product rests on one claim: a keeper holding
 * KEEPER_PERMISSION can run a position end to end and CANNOT move a single
 * token anywhere but the owner's accounts. That claim is enforced by cp-amm,
 * not by our code, so it has to be proved against the real program binary.
 *
 * The positive cases show the keeper can work. The negative cases are the
 * point: they show it cannot steal, and that unwinding stays with the owner.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { Keypair, PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import {
  CpAmm,
  derivePositionAddress,
  derivePositionNftAccount,
  encodeDelegatePermissions,
  getTokenProgram,
  PositionDelegatePermission,
} from "@meteora-ag/cp-amm-sdk";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";

import {
  createAndFundWallet,
  createPool,
  createSvmConnection,
  createUsersAndFund,
  DECIMALS,
  executeTransaction,
  getBalance,
  getOrCreateAssociatedTokenAccount,
  getPool,
  getPosition,
  getTokenAccount,
  initializeSVM,
  type LiteSVM,
  mintTo,
  setupTestContext,
  U64_MAX,
} from "../helpers/vendor/index.js";

import {
  ANCHOR_CONSTRAINT_TOKEN_OWNER,
  CpAmmError,
  KEEPER_PERMISSION,
} from "../../src/config/constants.js";
import { auditKeeperPermission } from "../../src/lib/permissions.js";
import {
  buildDelegatedAddLiquidityIx,
  buildDelegatedClaimFeeIx,
  buildDelegatedRemoveLiquidityIx,
  type DelegatedPositionContext,
} from "../../src/lib/delegated.js";
import { Transaction } from "@solana/web3.js";

const FULL_AMOUNT = new BN(1_000_000 * 10 ** DECIMALS);

/** Runs `fn`, expects it to throw, and returns the error message. */
async function expectFailure(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
  throw new Error("expected the transaction to fail, but it succeeded");
}

describe("Stage 1: keeper delegation trust model", () => {
  let svm: LiteSVM;
  let payer: Keypair;
  let creator: Keypair;
  let owner: Keypair;
  let keeper: Keypair;
  let tokenAMint: PublicKey;
  let tokenBMint: PublicKey;
  let amm: CpAmm;
  let pool: PublicKey;
  let position: PublicKey;
  let positionNft: PublicKey;
  let positionNftAccount: PublicKey;
  let ctx: DelegatedPositionContext;
  let keeperTokenA: PublicKey;
  let keeperTokenB: PublicKey;

  beforeEach(async () => {
    svm = initializeSVM();
    const root = createAndFundWallet(svm);
    const prepared = setupTestContext(svm, root, false);

    payer = prepared.payer;
    creator = prepared.poolCreator;
    owner = prepared.user;
    tokenAMint = prepared.tokenAMint;
    tokenBMint = prepared.tokenBMint;

    keeper = createUsersAndFund(svm, root);

    // The keeper funds its own side of add_liquidity: a delegate's signature
    // gives it no spending authority over the owner's ATAs.
    for (const mint of [tokenAMint, tokenBMint]) {
      mintTo(svm, root, mint, root, keeper.publicKey, BigInt(FULL_AMOUNT.toString()));
    }

    amm = new CpAmm(createSvmConnection(svm));
    ({ pool } = await createPool(svm, amm, payer, creator, tokenAMint, tokenBMint));

    // Owner opens their own position and seeds it with liquidity.
    positionNft = Keypair.generate().publicKey;
    const nftKeypair = Keypair.generate();
    positionNft = nftKeypair.publicKey;
    position = derivePositionAddress(positionNft);
    positionNftAccount = derivePositionNftAccount(positionNft);

    const createTx = await amm.createPosition({
      owner: owner.publicKey,
      payer: payer.publicKey,
      pool,
      positionNft,
    });
    executeTransaction(svm, createTx, [payer, nftKeypair]);

    const poolState = getPool(svm, amm._program, pool);
    const { liquidityDelta } = amm.getDepositQuote({
      inAmount: new BN(100 * 10 ** DECIMALS),
      isTokenA: true,
      sqrtPrice: poolState.sqrtPrice,
      minSqrtPrice: poolState.sqrtMinPrice,
      maxSqrtPrice: poolState.sqrtMaxPrice,
      collectFeeMode: poolState.collectFeeMode,
      tokenAAmount: poolState.tokenAAmount,
      tokenBAmount: poolState.tokenBAmount,
      liquidity: poolState.liquidity,
    });

    const addTx = await amm.addLiquidity({
      owner: owner.publicKey,
      pool,
      position,
      positionNftAccount,
      liquidityDelta,
      maxAmountTokenA: FULL_AMOUNT,
      maxAmountTokenB: FULL_AMOUNT,
      tokenAAmountThreshold: U64_MAX,
      tokenBAmountThreshold: U64_MAX,
      tokenAMint: poolState.tokenAMint,
      tokenBMint: poolState.tokenBMint,
      tokenAVault: poolState.tokenAVault,
      tokenBVault: poolState.tokenBVault,
      tokenAProgram: getTokenProgram(poolState.tokenAFlag),
      tokenBProgram: getTokenProgram(poolState.tokenBFlag),
    });
    executeTransaction(svm, addTx, [owner]);

    // Owner grants the keeper exactly KEEPER_PERMISSION. This is the only
    // transaction in the whole system that transfers any authority.
    const grantTx = await amm.updateDelegatePermission({
      owner: owner.publicKey,
      position,
      positionNftAccount,
      delegate: keeper.publicKey,
      permission: KEEPER_PERMISSION,
    });
    executeTransaction(svm, grantTx, [owner]);

    keeperTokenA = getOrCreateAssociatedTokenAccount(svm, keeper, tokenAMint, keeper.publicKey);
    keeperTokenB = getOrCreateAssociatedTokenAccount(svm, keeper, tokenBMint, keeper.publicKey);
    const ownerTokenA = getOrCreateAssociatedTokenAccount(svm, payer, tokenAMint, owner.publicKey);
    const ownerTokenB = getOrCreateAssociatedTokenAccount(svm, payer, tokenBMint, owner.publicKey);

    ctx = {
      pool,
      position,
      positionNftAccount,
      owner: owner.publicKey,
      keeper: keeper.publicKey,
      ownerTokenAAccount: ownerTokenA,
      ownerTokenBAccount: ownerTokenB,
      tokenAMint: poolState.tokenAMint,
      tokenBMint: poolState.tokenBMint,
      tokenAVault: poolState.tokenAVault,
      tokenBVault: poolState.tokenBVault,
      tokenAProgram: getTokenProgram(poolState.tokenAFlag),
      tokenBProgram: getTokenProgram(poolState.tokenBFlag),
    };
  });

  it("KEEPER_PERMISSION is exactly the four ToOwner-safe bits", () => {
    expect(KEEPER_PERMISSION).toBe(
      encodeDelegatePermissions([
        PositionDelegatePermission.AddLiquidity,
        PositionDelegatePermission.RemoveLiquidityToOwner,
        PositionDelegatePermission.ClaimPositionFeeToOwner,
        PositionDelegatePermission.ClaimRewardToOwner,
      ]),
    );
    expect(KEEPER_PERMISSION).toBe(85);
    expect(auditKeeperPermission(KEEPER_PERMISSION).ok).toBe(true);
  });

  it("the audit rejects any wider mask", () => {
    const wide = encodeDelegatePermissions([
      PositionDelegatePermission.AddLiquidity,
      PositionDelegatePermission.RemoveLiquidity,
    ]);
    const audit = auditKeeperPermission(wide);
    expect(audit.ok).toBe(false);
    expect(audit.problems.join(" ")).toContain("RemoveLiquidity");
  });

  it("the grant lands on-chain and registers the keeper as NFT delegate", () => {
    const state = getPosition(svm, amm._program, position);
    expect(state.delegatePermission).toBe(KEEPER_PERMISSION);

    const nftAccount = getTokenAccount(svm, positionNftAccount);
    expect(nftAccount.delegateOption).toBe(1);
    expect(nftAccount.delegate.toBase58()).toBe(keeper.publicKey.toBase58());
    // The approve must be for amount 0; a non-zero amount is rejected on-chain.
    expect(nftAccount.delegatedAmount.toString()).toBe("0");
  });

  it("POSITIVE: the keeper can add liquidity from its own accounts", async () => {
    const before = getPosition(svm, amm._program, position);
    const ix = await buildDelegatedAddLiquidityIx(
      amm._program as never,
      { ...ctx, sourceTokenAAccount: keeperTokenA, sourceTokenBAccount: keeperTokenB },
      {
        liquidityDelta: before.unlockedLiquidity.divn(10),
        tokenAAmountThreshold: U64_MAX,
        tokenBAmountThreshold: U64_MAX,
      },
    );
    executeTransaction(svm, new Transaction().add(ix), [keeper]);

    const after = getPosition(svm, amm._program, position);
    expect(after.unlockedLiquidity.gt(before.unlockedLiquidity)).toBe(true);
  });

  it("POSITIVE: the keeper can remove liquidity to the owner's accounts", async () => {
    const posBefore = getPosition(svm, amm._program, position);
    const ownerABefore = getBalance(svm, ctx.ownerTokenAAccount);
    const keeperABefore = getBalance(svm, keeperTokenA);

    const ix = await buildDelegatedRemoveLiquidityIx(amm._program as never, ctx, {
      liquidityDelta: posBefore.unlockedLiquidity.divn(2),
      tokenAAmountThreshold: new BN(0),
      tokenBAmountThreshold: new BN(0),
    });
    executeTransaction(svm, new Transaction().add(ix), [keeper]);

    const posAfter = getPosition(svm, amm._program, position);
    expect(posAfter.unlockedLiquidity.lt(posBefore.unlockedLiquidity)).toBe(true);
    // Value went to the owner, and the keeper's own balance did not move.
    expect(getBalance(svm, ctx.ownerTokenAAccount).gt(ownerABefore)).toBe(true);
    expect(getBalance(svm, keeperTokenA).eq(keeperABefore)).toBe(true);
  });

  it("NEGATIVE: the keeper cannot remove liquidity to its own accounts", async () => {
    const posBefore = getPosition(svm, amm._program, position);
    const message = await expectFailure(async () => {
      const ix = await buildDelegatedRemoveLiquidityIx(
        amm._program as never,
        { ...ctx, ownerTokenAAccount: keeperTokenA, ownerTokenBAccount: keeperTokenB },
        {
          liquidityDelta: posBefore.unlockedLiquidity.divn(2),
          tokenAAmountThreshold: new BN(0),
          tokenBAmountThreshold: new BN(0),
        },
      );
      executeTransaction(svm, new Transaction().add(ix), [keeper]);
    });
    expect(message).toContain("IncorrectATA");
    expect(message).toContain(CpAmmError.IncorrectATA.hex);
  });

  it("NEGATIVE: the keeper cannot claim fees to its own accounts", async () => {
    const message = await expectFailure(async () => {
      const ix = await buildDelegatedClaimFeeIx(amm._program as never, {
        ...ctx,
        ownerTokenAAccount: keeperTokenA,
        ownerTokenBAccount: keeperTokenB,
      });
      executeTransaction(svm, new Transaction().add(ix), [keeper]);
    });
    expect(message).toContain("IncorrectATA");
    expect(message).toContain(CpAmmError.IncorrectATA.hex);
  });

  it("NEGATIVE: the keeper cannot close the position", async () => {
    const message = await expectFailure(async () => {
      const tx = await amm.closePosition({
        owner: keeper.publicKey,
        pool,
        position,
        positionNftMint: positionNft,
        positionNftAccount,
      });
      executeTransaction(svm, tx, [keeper]);
    });
    expect(message).toContain(ANCHOR_CONSTRAINT_TOKEN_OWNER.hex);
  });

  it("NEGATIVE: the owner can revoke and the keeper stops working", async () => {
    const revokeTx = await amm.updateDelegatePermission({
      owner: owner.publicKey,
      position,
      positionNftAccount,
      delegate: keeper.publicKey,
      permission: 0,
    });
    executeTransaction(svm, revokeTx, [owner]);
    expect(getPosition(svm, amm._program, position).delegatePermission).toBe(0);

    const posBefore = getPosition(svm, amm._program, position);
    const message = await expectFailure(async () => {
      const ix = await buildDelegatedRemoveLiquidityIx(amm._program as never, ctx, {
        liquidityDelta: posBefore.unlockedLiquidity.divn(2),
        tokenAAmountThreshold: new BN(0),
        tokenBAmountThreshold: new BN(0),
      });
      executeTransaction(svm, new Transaction().add(ix), [keeper]);
    });
    expect(message).toContain("InvalidPermission");
    expect(message).toContain(CpAmmError.InvalidPermission.hex);
  });
});
