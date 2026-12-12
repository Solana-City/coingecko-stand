/**
 * CoinGecko Pro API, server side only. The key never leaves this file: it is
 * COINGECKO_API_KEY (no NEXT_PUBLIC_ prefix), so Next never bundles it, and
 * only the app/api/coingecko route imports this module.
 *
 * Every call goes through Next's fetch cache (`next.revalidate`), so a price
 * board read by a hundred players costs one upstream call per window, not a
 * hundred. That is what keeps the stand inside the plan's monthly calls.
 *
 * Onchain (GeckoTerminal) endpoints use the network id "solana", never a
 * CoinGecko asset-platform id.
 */
import type { CgBag, CgBagItem, CgChart, CgCheck, CgLevel, CgMood, CgToken, CgXray } from "./types";

const BASE = "https://pro-api.coingecko.com/api/v3";
const TIMEOUT_MS = 10_000;
const NET = "solana";

/** Base58, 32-44 chars: a Solana address, checked before it costs a call. */
export const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** The price board's tokens, in board order. Verified mints only: never look tokens up by ticker. */
export const BOARD_MINTS: readonly string[] = [
  "So11111111111111111111111111111111111111112", // SOL (wrapped)
  "SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3", // SKR, the Seeker token: second, so Seeker players find it first
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", // JUP
  "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", // BONK
  "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", // WIF
  "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", // JTO
  "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", // PYTH
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", // RAY
  "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE", // ORCA
  "rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof", // RENDER
];

/** Stablecoins and SOL itself are never "hot": they trend because everything trades against them. */
const NOT_HOT = new Set([
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

export class CgError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** One cached GET. `revalidate` is the shared cache window in seconds. */
async function cg(path: string, revalidate: number): Promise<any> {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new CgError("CoinGecko is not set up on this server.", 503);
  const res = await fetch(`${BASE}${path}`, {
    headers: { "x-cg-pro-api-key": key, accept: "application/json" },
    next: { revalidate },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 404) throw new CgError("CoinGecko does not know that token.", 404);
  // 401/403: the key expired or this endpoint needs a paid plan. Players see one
  // calm line, the stand keeps every view that still answers.
  if (res.status === 401 || res.status === 403) throw new CgError("CoinGecko is resting, come back later.", 503);
  if (res.status === 429) throw new CgError("CoinGecko is busy, try again in a minute.", 429);
  if (!res.ok) throw new CgError(`CoinGecko answered ${res.status}.`, 502);
  return res.json();
}

/** "12.3" or 12.3 → 12.3; anything else → null. CoinGecko sends most numbers as strings. */
function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

const tokenId = (mint: string) => `${NET}_${mint}`;

function toToken(t: any, change24h: number | null = null): CgToken {
  const a = t?.attributes ?? {};
  return {
    mint: str(a.address),
    symbol: str(a.symbol).toUpperCase(),
    name: str(a.name),
    image: typeof a.image_url === "string" && a.image_url !== "missing.png" ? a.image_url : null,
    price: num(a.price_usd),
    change24h,
    volume24h: num(a.volume_usd?.h24),
    liquidity: num(a.total_reserve_in_usd),
    marketCap: num(a.market_cap_usd) ?? num(a.fdv_usd),
  };
}

function poolMap(included: unknown): Map<string, any> {
  const m = new Map<string, any>();
  if (Array.isArray(included)) for (const p of included) if (p?.type === "pool") m.set(p.id, p);
  return m;
}

// ── Price board ─────────────────────────────────────────────────────────

export async function getBoard(): Promise<CgToken[]> {
  const ids = BOARD_MINTS.join(",");
  // The 24h change comes from the simple price call: a token's top pool can
  // have it on the quote side (SOL's does), where the pool's change is the
  // other token's.
  const [d, p] = await Promise.all([
    cg(`/onchain/networks/${NET}/tokens/multi/${ids}`, 60),
    cg(`/onchain/simple/networks/${NET}/token_price/${ids}?include_24hr_price_change=true`, 60).catch(() => null),
  ]);
  const changes = p?.data?.attributes?.h24_price_change_percentage ?? {};
  const byMint = new Map<string, CgToken>();
  for (const t of Array.isArray(d.data) ? d.data : []) {
    const token = toToken(t, num(changes[str(t?.attributes?.address)]));
    // The board's SOL is wrapped SOL: its "market cap" counts only the wrapped
    // supply (under $1B against SOL's tens of billions), so it shows none.
    if (token.mint === BOARD_MINTS[0]) { token.name = "Solana"; token.marketCap = null; }
    if (token.mint) byMint.set(token.mint, token);
  }
  return BOARD_MINTS.map((m) => byMint.get(m)).filter((t): t is CgToken => !!t);
}

// ── Hot today ───────────────────────────────────────────────────────────

export async function getTrending(limit = 5): Promise<CgToken[]> {
  const d = await cg(`/onchain/networks/${NET}/trending_pools?include=base_token&duration=24h`, 300);
  const tokens = new Map<string, any>();
  if (Array.isArray(d.included)) for (const t of d.included) if (t?.type === "token") tokens.set(t.id, t);
  const out: CgToken[] = [];
  const seen = new Set<string>();
  for (const pool of Array.isArray(d.data) ? d.data : []) {
    const tid = pool?.relationships?.base_token?.data?.id;
    const t = tid ? tokens.get(tid) : null;
    const mint = str(t?.attributes?.address);
    if (!t || !mint || seen.has(mint) || NOT_HOT.has(mint)) continue;
    seen.add(mint);
    const pa = pool.attributes ?? {};
    out.push({
      mint,
      symbol: str(t.attributes.symbol).toUpperCase(),
      name: str(t.attributes.name),
      image: typeof t.attributes.image_url === "string" && t.attributes.image_url !== "missing.png" ? t.attributes.image_url : null,
      price: num(pa.base_token_price_usd),
      change24h: num(pa.price_change_percentage?.h24),
      volume24h: num(pa.volume_usd?.h24),
      liquidity: num(pa.reserve_in_usd),
      marketCap: num(pa.market_cap_usd) ?? num(pa.fdv_usd),
    });
    if (out.length >= limit) break;
  }
  return out;
}

// ── Card chart ──────────────────────────────────────────────────────────

export async function getChart(mint: string): Promise<CgChart> {
  const d = await cg(`/onchain/networks/${NET}/tokens/${mint}/ohlcv/day?aggregate=1&limit=7&currency=usd`, 1800);
  const rows: unknown[] = Array.isArray(d?.data?.attributes?.ohlcv_list) ? d.data.attributes.ohlcv_list : [];
  // Rows are [time, open, high, low, close, volume], newest first.
  const closes = rows
    .map((r) => (Array.isArray(r) ? { t: num(r[0]) ?? 0, c: num(r[4]) } : null))
    .filter((r): r is { t: number; c: number } => !!r && r.c !== null)
    .sort((a, b) => a.t - b.t)
    .map((r) => r.c);
  return { mint, closes };
}

// ── Market mood ─────────────────────────────────────────────────────────

export async function getMood(): Promise<CgMood> {
  const d = await cg(`/global/fear_and_greed_chart?days=7`, 3600);
  const rows: unknown[] = Array.isArray(d?.fear_and_greed) ? d.fear_and_greed : [];
  const points = rows
    .map((r) => (Array.isArray(r) ? { t: num(r[0]) ?? 0, v: num(r[1]), s: str(r[2]) } : null))
    .filter((r): r is { t: number; v: number; s: string } => !!r && r.v !== null)
    .sort((a, b) => a.t - b.t);
  const last = points[points.length - 1];
  if (!last) throw new CgError("No market mood today.", 502);
  return { value: last.v, sentiment: last.s || sentimentOf(last.v), week: points.map((p) => p.v) };
}

function sentimentOf(v: number): string {
  if (v <= 30) return "extreme_fear";
  if (v <= 45) return "fear";
  if (v <= 55) return "neutral";
  if (v <= 70) return "greed";
  return "extreme_greed";
}

// ── Token X-ray ─────────────────────────────────────────────────────────

const RANK: Record<CgLevel, number> = { unknown: 0, green: 1, yellow: 2, red: 3 };

/** "yes"/"no" strings, an address, or null: anything but "no"/null means the power still exists. */
function authorityActive(v: unknown): boolean | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") return null;
  return v.toLowerCase() !== "no";
}

export function usd(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function ageText(days: number): string {
  if (days < 1) return `${Math.max(1, Math.round(days * 24))} hours`;
  if (days < 60) return `${Math.round(days)} days`;
  if (days < 730) return `${Math.round(days / 30)} months`;
  return `${Math.round(days / 365)} years`;
}

/** GeckoTerminal's 0-100 score from which a verified token counts as established. */
const TRUSTED_SCORE = 60;

/**
 * How worrying the ten biggest wallets are. On an established token they are
 * mostly exchanges, treasuries and vesting (SOL 60%, JUP 65%), so concentration
 * alone is a warning there. On any other token over half is still a red.
 */
export function holdersLevel(top10: number, verified: boolean, score: number | null): CgLevel {
  if (top10 <= 30) return "green";
  if (top10 <= 50) return "yellow";
  return verified && score !== null && score >= TRUSTED_SCORE ? "yellow" : "red";
}

export async function getXray(mint: string): Promise<CgXray> {
  const [info, data] = await Promise.all([
    cg(`/onchain/networks/${NET}/tokens/${mint}/info`, 600),
    cg(`/onchain/networks/${NET}/tokens/${mint}?include=top_pools`, 120),
  ]);
  const i = info?.data?.attributes ?? {};
  const pools = poolMap(data?.included);
  const token = toToken(data?.data);
  const checks: CgCheck[] = [];

  // Honeypot: you can buy, you can never sell. Sent as "yes" / "no" / "unknown".
  const honeypot = typeof i.is_honeypot === "string" ? i.is_honeypot.toLowerCase() : i.is_honeypot;
  if (honeypot === true || honeypot === "yes") checks.push({ id: "honeypot", level: "red", label: "SELLING", line: "You could buy it but never sell it" });
  else if (honeypot === false || honeypot === "no") checks.push({ id: "honeypot", level: "green", label: "SELLING", line: "You can sell it" });

  // Authorities. Big issuers keep them on purpose (USDC can freeze), so a warning, not a verdict.
  const mintOn = authorityActive(i.mint_authority);
  if (mintOn !== null) checks.push(mintOn
    ? { id: "mint", level: "yellow", label: "SUPPLY", line: "Someone can still print more of it" }
    : { id: "mint", level: "green", label: "SUPPLY", line: "No one can print more of it" });
  const freezeOn = authorityActive(i.freeze_authority);
  if (freezeOn !== null) checks.push(freezeOn
    ? { id: "freeze", level: "yellow", label: "FREEZE", line: "Someone can freeze it in your wallet" }
    : { id: "freeze", level: "green", label: "FREEZE", line: "No one can freeze it in your wallet" });

  // Liquidity: how much can actually change hands.
  if (token.liquidity !== null) {
    const l = token.liquidity;
    checks.push({
      id: "liquidity", label: "LIQUIDITY",
      level: l < 10_000 ? "red" : l < 100_000 ? "yellow" : "green",
      line: l < 10_000 ? `Only ${usd(l)} to trade with, prices jump` : `${usd(l)} ready to trade`,
    });
  }

  // Age of its oldest top pool. Old tokens move to newer pools (Bonk's top
  // pool is months old, the token years), so it reads "at least".
  const created = Math.min(...[...pools.values()].map((p) => Date.parse(str(p?.attributes?.pool_created_at))).filter(Number.isFinite));
  if (Number.isFinite(created)) {
    const days = (Date.now() - created) / 86_400_000;
    checks.push({
      id: "age", label: "AGE",
      level: days < 1 ? "red" : days < 7 ? "yellow" : "green",
      line: `Trading for at least ${ageText(days)}`,
    });
  }

  // How much the ten biggest wallets hold.
  const top10 = num(i.holders?.distribution_percentage?.top_10);
  if (top10 !== null) {
    checks.push({
      id: "holders", label: "HOLDERS",
      level: holdersLevel(top10, i.gt_verified === true, num(i.gt_score)),
      line: `Top 10 wallets hold ${Math.round(top10)}%`,
    });
  }

  const verdict = checks.reduce<CgLevel>((worst, c) => (RANK[c.level] > RANK[worst] ? c.level : worst), "unknown");
  return {
    mint,
    symbol: token.symbol || str(i.symbol).toUpperCase(),
    name: token.name || str(i.name),
    image: token.image ?? (typeof i.image_url === "string" && i.image_url !== "missing.png" ? i.image_url : null),
    price: token.price,
    verdict,
    gtScore: num(i.gt_score),
    verified: i.gt_verified === true,
    checks,
  };
}

// ── My bag ──────────────────────────────────────────────────────────────

export async function getBag(wallet: string): Promise<CgBag> {
  const [bal, pnl] = await Promise.all([
    cg(`/onchain/wallets/${wallet}/balances?networks=${NET}&value_usd_min=0.01&per_page=30`, 120),
    // PnL is the nice-to-have: a wallet that never swapped still has a bag.
    cg(`/onchain/wallets/${wallet}/pnl?networks=${NET}&per_page=100`, 300).catch(() => null),
  ]);
  const b = bal?.data?.attributes ?? {};
  const p = pnl?.data?.attributes ?? {};

  const pnlByMint = new Map<string, number>();
  for (const s of Array.isArray(p.token_stats) ? p.token_stats : []) {
    const r = num(s?.realized_pnl_usd) ?? 0;
    const u = num(s?.unrealized_pnl_usd) ?? 0;
    if (typeof s?.address === "string") pnlByMint.set(s.address, r + u);
  }

  let change24hUsd: number | null = null;
  const items: CgBagItem[] = [];
  for (const x of Array.isArray(b.balances) ? b.balances : []) {
    const value = num(x?.value_usd);
    if (value === null || value <= 0) continue;
    const change = num(x?.h24_price_change_percentage);
    if (change !== null) {
      // value now = value before * (1 + change), so the USD move is value - value / (1 + change).
      change24hUsd = (change24hUsd ?? 0) + (value - value / (1 + change / 100));
    }
    const mint = str(x?.address);
    items.push({
      mint,
      symbol: str(x?.symbol).toUpperCase(),
      name: str(x?.name),
      value,
      change24h: change,
      pnl: pnlByMint.get(mint) ?? null,
    });
  }
  items.sort((a, c) => c.value - a.value);

  return {
    wallet,
    totalValue: num(b.total_value_usd) ?? items.reduce((s, it) => s + it.value, 0),
    change24hUsd,
    realizedPnl: pnl ? num(p.total_realized_pnl_usd) : null,
    unrealizedPnl: pnl ? num(p.total_unrealized_pnl_usd) : null,
    items: items.slice(0, 12),
  };
}
