import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getBag, getBoard, getChart, getMood, getTrending, getXray, holdersLevel } from "./server";
import board from "./__fixtures__/board.json";
import simple from "./__fixtures__/simple.json";
import trending from "./__fixtures__/trending.json";
import chart from "./__fixtures__/chart.json";
import mood from "./__fixtures__/mood.json";
import bonkInfo from "./__fixtures__/bonk-info.json";
import bonkToken from "./__fixtures__/bonk-token.json";
import freshInfo from "./__fixtures__/fresh-info.json";
import freshToken from "./__fixtures__/fresh-token.json";
import balances from "./__fixtures__/balances.json";

/**
 * The fixtures are real CoinGecko answers (2026-12-04, trimmed to the fields
 * read), so these tests pin the shapes the live API sends, not the docs'.
 */

const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const FRESH = "HZaqG2tQp82rWueMWVAAvsVdHZh1GUXzbKFqBAdLpump";
const WALLET = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

function route(url: string): unknown {
  if (url.includes("/simple/")) return simple;
  if (url.includes("/tokens/multi/")) return board;
  if (url.includes("/trending_pools")) return trending;
  if (url.includes("/ohlcv/")) return chart;
  if (url.includes("/fear_and_greed")) return mood;
  if (url.includes(`${BONK}/info`)) return bonkInfo;
  if (url.includes(`${BONK}?`)) return bonkToken;
  if (url.includes(`${FRESH}/info`)) return freshInfo;
  if (url.includes(`${FRESH}?`)) return freshToken;
  if (url.includes("/balances")) return balances;
  return null;
}

beforeEach(() => {
  vi.stubEnv("COINGECKO_API_KEY", "test");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-04T06:30:00Z"));
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const body = route(url);
    return new Response(JSON.stringify(body), { status: body ? 200 : 404 });
  }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("coingecko server", () => {
  it("board: 24h change comes from the simple price, SOL hides its wrapped market cap", async () => {
    const b = await getBoard();
    const sol = b.find((t) => t.symbol === "SOL")!;
    expect(sol.change24h).toBeCloseTo(1.787, 2);
    expect(sol.marketCap).toBeNull();
    expect(sol.name).toBe("Solana");
    expect(b.every((t) => t.price !== null)).toBe(true);
  });

  it("trending: skips SOL and stables, at most 5", async () => {
    const t = await getTrending();
    expect(t.length).toBeGreaterThan(0);
    expect(t.length).toBeLessThanOrEqual(5);
    expect(t.some((x) => x.mint.startsWith("So111"))).toBe(false);
  });

  it("chart: closes oldest first", async () => {
    const c = await getChart(BONK);
    expect(c.closes).toHaveLength(7);
    expect(c.closes[6]).toBeCloseTo(0.0000020045, 9);
  });

  it("mood: last point, sentiment word", async () => {
    const m = await getMood();
    expect(m.value).toBe(19);
    expect(m.sentiment).toBe("extreme_fear");
  });

  it("xray: an old token with concentrated holders is yellow, a day-old one red", async () => {
    const bonk = await getXray(BONK);
    expect(bonk.verdict).toBe("yellow");
    expect(bonk.checks.find((c) => c.id === "mint")?.level).toBe("green");
    // is_honeypot is "unknown" for both: no check rather than a false green.
    expect(bonk.checks.some((c) => c.id === "honeypot")).toBe(false);
    const fresh = await getXray(FRESH);
    expect(fresh.verdict).toBe("red");
    expect(fresh.checks.find((c) => c.id === "age")?.level).toBe("red");
  });

  it("holders: over half is red, unless the token is verified and well scored", () => {
    expect(holdersLevel(65, true, 89.6)).toBe("yellow"); // JUP
    expect(holdersLevel(65, false, 89.6)).toBe("red");
    expect(holdersLevel(65, true, 40)).toBe("red");
    expect(holdersLevel(65, true, null)).toBe("red");
    expect(holdersLevel(45, false, null)).toBe("yellow");
    expect(holdersLevel(17, false, null)).toBe("green");
  });

  it("xray: a trusted token's concentration is a warning, its other dangers still red", async () => {
    const scan = async (mint: string, info: typeof bonkInfo | typeof freshInfo, token: unknown) => {
      const a = info.data.attributes;
      const body = { data: { ...info.data, attributes: { ...a, gt_verified: true, gt_score: 90, holders: { distribution_percentage: { top_10: "65" } } } } };
      vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(url.includes("/info") ? body : token))));
      return getXray(mint);
    };
    const old = await scan(BONK, bonkInfo, bonkToken);
    expect(old.checks.find((c) => c.id === "holders")).toMatchObject({ level: "yellow", line: "Top 10 wallets hold 65%" });
    expect(old.verdict).toBe("yellow");
    expect((await scan(FRESH, freshInfo, freshToken)).verdict).toBe("red"); // a day old
  });

  it("bag: value, 24h move and items, with no PnL", async () => {
    const b = await getBag(WALLET);
    expect(b.totalValue).toBeGreaterThan(0);
    expect(b.items[0].symbol).toBe("SOL");
    expect(b.change24hUsd).not.toBeNull();
    expect(b.realizedPnl).toBeNull();
  });

  it("no key: a 503 the stand can show", async () => {
    vi.stubEnv("COINGECKO_API_KEY", "");
    await expect(getMood()).rejects.toMatchObject({ status: 503 });
  });
});
