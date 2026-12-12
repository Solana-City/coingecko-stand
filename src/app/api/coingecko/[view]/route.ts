import { NextRequest, NextResponse } from "next/server";
import { CgError, SOLANA_ADDRESS, getBag, getBoard, getChart, getMood, getTrending, getXray } from "@/lib/coingecko/server";

/**
 * The CoinGecko stand's data, one route per panel view:
 *
 *   GET /api/coingecko/board                  price board tokens
 *   GET /api/coingecko/trending               hot today on Solana
 *   GET /api/coingecko/mood                   fear and greed, last 7 days
 *   GET /api/coingecko/chart?mint=<mint>      7 daily closes for a card
 *   GET /api/coingecko/xray?mint=<mint>       token X-ray (traffic light)
 *   GET /api/coingecko/bag?wallet=<address>   a wallet's value and PnL
 *
 * Upstream calls are cached in lib/coingecko/server.ts; the CDN headers here
 * let Vercel's edge answer repeats without waking the function at all.
 */

/** Seconds the CDN may serve a response, per view. Matches the upstream cache windows. */
const CDN_SECONDS: Record<string, number> = {
  board: 60, trending: 300, mood: 3600, chart: 1800, xray: 120, bag: 120,
};

export async function GET(request: NextRequest, ctx: { params: Promise<{ view: string }> }) {
  const { view } = await ctx.params;
  const q = request.nextUrl.searchParams;
  try {
    const data = await run(view, q);
    const s = CDN_SECONDS[view] ?? 60;
    return NextResponse.json({ ok: true, data }, {
      headers: { "Cache-Control": `public, s-maxage=${s}, stale-while-revalidate=${s * 2}` },
    });
  } catch (err) {
    const status = err instanceof CgError ? err.status : 502;
    const error = err instanceof CgError ? err.message : "CoinGecko is not answering right now.";
    return NextResponse.json({ ok: false, error }, { status });
  }
}

async function run(view: string, q: URLSearchParams) {
  switch (view) {
    case "board": return getBoard();
    case "trending": return getTrending();
    case "mood": return getMood();
    case "chart": return getChart(address(q.get("mint")));
    case "xray": return getXray(address(q.get("mint")));
    case "bag": return getBag(address(q.get("wallet")));
    default: throw new CgError("Unknown view.", 404);
  }
}

function address(v: string | null): string {
  const a = (v ?? "").trim();
  if (!SOLANA_ADDRESS.test(a)) throw new CgError("That is not a Solana address.", 400);
  return a;
}
