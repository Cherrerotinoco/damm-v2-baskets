/**
 * The public origin, used for canonical URLs, og:url, robots and the sitemap.
 *
 * Unset, it falls back to localhost, which is right for development and wrong
 * for anything a crawler can reach. `npx wrangler secret`-style config is not
 * needed — it is not a secret — but it must be set per environment;
 * wrangler.jsonc sets it for the deployed Worker.
 */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
}
