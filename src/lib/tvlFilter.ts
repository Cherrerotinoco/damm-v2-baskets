/**
 * The minimum pool depth a token must have to be offered.
 *
 * Depth is the only filter this product applies. It is a deliberate choice,
 * not an oversight: it is objective, it comes straight from the indexer, and
 * it is the number that decides whether a given deposit can enter and leave
 * without being the whole market.
 *
 * It does NOT mean a pool above the floor is a good one. A deep pool with no
 * trading earns nothing, and an unverified token can still collapse. Those
 * signals are labelled on each row and in the warnings rather than filtered,
 * so the user sees them and decides.
 */
export type TvlFloor = {
  value: number;
  label: string;
};

export const TVL_FLOORS: TvlFloor[] = [
  { value: 0, label: "No minimum" },
  { value: 10_000, label: "$10k+" },
  { value: 50_000, label: "$50k+" },
  { value: 250_000, label: "$250k+" },
  { value: 1_000_000, label: "$1M+" },
];

/**
 * Starting floor. Not zero: the first thing a new user sees should not be a
 * list of pools holding a few hundred dollars.
 */
export function defaultTvlFloor(): number {
  return 10_000;
}

/** Short form of a floor, for the results line. */
export function formatTvlFloor(value: number): string {
  if (value === 0) return "no minimum";
  if (value >= 1_000_000) return `$${value / 1_000_000}M`;
  return `$${value / 1_000}k`;
}
