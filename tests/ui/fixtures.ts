export const CANDIDATES = [
  {
    token: {
      address: "AAA111",
      symbol: "ETCHY",
      name: "Etchy",
      decimals: 6,
      is_verified: false,
      holders: 9000,
      price: 1,
    },
    poolAddress: "GXDY5bnnkzWsNrQX15faXe1pGDuxp5bGRU4fXKoNfPiQ",
    poolName: "ETCHY-WBTC",
    alternativeCount: 3,
    tvl: 195_758,
    volume24h: 118_142,
    feeTvlRatio24h: 0.01,
    flags: ["unverified token"],
  },
  {
    token: {
      address: "BBB222",
      symbol: "BCAT",
      name: "Bitcoin Cat",
      decimals: 6,
      is_verified: true,
      holders: 400,
      price: 1,
    },
    poolAddress: "AmwBErg7v39CRnwYirbG5Ssy7Ps3qHo6nA9ttmsZmfDm",
    poolName: "BCAT-WBTC",
    alternativeCount: 1,
    tvl: 23_737,
    volume24h: 0,
    feeTvlRatio24h: 0,
    flags: ["few holders", "no 24h volume"],
  },
];

export function mockPoolsFetch() {
  return async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/api/pools")) {
      return new Response(
        JSON.stringify({
          quote: "q",
          // WBTC-ish, so a typed amount converts to a realistic dollar figure.
          quotePrice: 100_000,
          count: CANDIDATES.length,
          candidates: CANDIDATES,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    throw new Error(`unexpected fetch: ${url}`);
  };
}
