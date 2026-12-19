/**
 * Client for the DAMM v2 Data API.
 * Docs: https://docs.meteora.ag/developer-guides/damm-v2/api-reference/overview
 * Rate limit: 10 requests per second. Server-side only.
 */
const BASE = "https://damm-v2.datapi.meteora.ag";

export type ApiToken = {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  is_verified: boolean;
  holders: number;
  freeze_authority_disabled: boolean;
  total_supply: number;
  price: number;
  market_cap: number;
};

export type ApiPool = {
  address: string;
  name: string;
  token_x: ApiToken;
  token_y: ApiToken;
  token_x_amount: number;
  token_y_amount: number;
  tvl: number;
  current_price: number;
  created_at: number;
  is_blacklisted: boolean;
  tags: string[] | null;
  has_farm: boolean;
  volume: Record<string, number> | null;
  fees: Record<string, number> | null;
  fee_tvl_ratio: Record<string, number> | null;
  vault_x: string;
  vault_y: string;
  pool_config: string | null;
  permanent_lock_liquidity: number;
};

type PageResponse = {
  total: number;
  pages: number;
  current_page: number;
  page_size: number;
  data: ApiPool[];
};

async function getPools(params: Record<string, string>): Promise<PageResponse> {
  const url = new URL(`${BASE}/pools`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  const res = await fetch(url, { next: { revalidate: 60 } });
  if (!res.ok) {
    throw new Error(`DAMM v2 API ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as PageResponse;
}

/**
 * Every pool that pairs `quoteMint` against something else.
 *
 * The API filters one side at a time, so we query both and merge. This is what
 * makes the token search honest: a token only appears if it actually has a
 * DAMM v2 pool against the basket's quote asset, so nothing can be added to a
 * basket that cannot then be deployed.
 */
export async function poolsAgainstQuote(
  quoteMint: string,
  pageSize = 500,
): Promise<ApiPool[]> {
  const [asX, asY] = await Promise.all([
    getPools({
      page: "1",
      page_size: String(pageSize),
      filter_by: `token_x=${quoteMint}`,
      sort_by: "tvl:desc",
    }),
    getPools({
      page: "1",
      page_size: String(pageSize),
      filter_by: `token_y=${quoteMint}`,
      sort_by: "tvl:desc",
    }),
  ]);

  const byAddress = new Map<string, ApiPool>();
  for (const pool of [...asX.data, ...asY.data]) byAddress.set(pool.address, pool);
  return [...byAddress.values()];
}
