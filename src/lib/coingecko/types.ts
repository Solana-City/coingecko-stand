/**
 * Shapes the CoinGecko stand's API routes send to the client.
 *
 * Client-safe: no key, no fetch. The routes in app/api/coingecko/* build these
 * from the raw CoinGecko / GeckoTerminal responses (lib/coingecko/server.ts),
 * so the panel never sees an upstream shape and a schema change upstream is
 * fixed in one place.
 */

/** One token on the price board. Numbers are USD; null when CoinGecko has none. */
export interface CgToken {
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  price: number | null;
  /** 24h change in percent, from the token's top pool. */
  change24h: number | null;
  volume24h: number | null;
  liquidity: number | null;
  marketCap: number | null;
}

/** One check in a token X-ray, already turned into a plain sentence. */
export type CgLevel = "green" | "yellow" | "red" | "unknown";

export interface CgCheck {
  id: "honeypot" | "mint" | "freeze" | "liquidity" | "age" | "holders";
  level: CgLevel;
  /** Short label for the icon row, e.g. "LIQUIDITY". */
  label: string;
  /** One line a new player understands, e.g. "Only $4.2K can be traded". */
  line: string;
}

export interface CgXray {
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  price: number | null;
  /** Worst level among the checks: the traffic light. */
  verdict: CgLevel;
  /** GeckoTerminal trust score, 0-100, null when unscored. */
  gtScore: number | null;
  verified: boolean;
  checks: CgCheck[];
}

/** A wallet's bag: what it holds and how it has done. */
export interface CgBagItem {
  mint: string;
  symbol: string;
  name: string;
  value: number;
  change24h: number | null;
  /** Realized + unrealized, USD. Null when the wallet never traded it on a DEX. */
  pnl: number | null;
}

export interface CgBag {
  wallet: string;
  totalValue: number;
  /** Total value change over 24h in USD, estimated from each token's 24h move. */
  change24hUsd: number | null;
  realizedPnl: number | null;
  unrealizedPnl: number | null;
  items: CgBagItem[];
}

/** Fear and greed: 0 (extreme fear) to 100 (extreme greed). */
export interface CgMood {
  value: number;
  sentiment: string;
  /** Oldest first, one point per day. */
  week: number[];
}

/** Daily closes for a card's little chart, oldest first. */
export interface CgChart {
  mint: string;
  closes: number[];
}

export type CgResult<T> = { ok: true; data: T } | { ok: false; error: string };
