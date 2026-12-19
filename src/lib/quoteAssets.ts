/** Quote assets a basket can be denominated in. The user picks one per basket. */
export type QuoteAsset = {
  symbol: string;
  name: string;
  mint: string;
  decimals: number;
  note?: string;
};

export const QUOTE_ASSETS: QuoteAsset[] = [
  {
    symbol: "WBTC",
    name: "Wrapped BTC (Portal)",
    mint: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
    decimals: 8,
    note: "Where the BTC-quoted pools actually are, but the thinner BTC wrapper on Solana.",
  },
  {
    symbol: "cbBTC",
    name: "Coinbase Wrapped BTC",
    mint: "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij",
    decimals: 8,
    note: "Deeper exit liquidity than WBTC, but far fewer pools quoted against it.",
  },
  {
    symbol: "SOL",
    name: "Wrapped SOL",
    mint: "So11111111111111111111111111111111111111112",
    decimals: 9,
  },
  {
    symbol: "USDC",
    name: "USD Coin",
    mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    decimals: 6,
  },
];

export function quoteBySymbol(symbol: string): QuoteAsset | undefined {
  return QUOTE_ASSETS.find((q) => q.symbol === symbol);
}
