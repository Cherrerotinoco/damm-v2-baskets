import { Connection, Keypair } from "@solana/web3.js";
import { readFileSync } from "node:fs";
import dotenv from "dotenv";

dotenv.config();

export function env(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`missing env var: ${name}`);
  return value;
}

export function getConnection(): Connection {
  return new Connection(env("RPC_URL"), "confirmed");
}

export function loadKeypair(path: string): Keypair {
  const raw = JSON.parse(readFileSync(path, "utf-8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(raw));
}

/** Stage 1 must never run against mainnet. */
export function assertDevnet(): void {
  const cluster = env("CLUSTER", "devnet");
  const rpc = env("RPC_URL");
  if (cluster !== "devnet" || rpc.includes("mainnet")) {
    throw new Error(
      `refusing to run: CLUSTER=${cluster} RPC_URL=${rpc}. Stage 1 is devnet only.`,
    );
  }
}
