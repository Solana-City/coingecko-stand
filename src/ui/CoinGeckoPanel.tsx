"use client";

/**
 * The CoinGecko stand: market data you can walk up to.
 *
 * Layout: a wide window in two columns, sized so nothing scrolls.
 *   LEFT   the Mood Meter (fear and greed as a needle gauge with a face that
 *          reacts), the three views as big tabs, and the attribution.
 *   RIGHT  the open view, each with a strong title and one plain line:
 *          PRICES  hot today on a podium, the Solana board as tiles, a card
 *                  per token with a 7-day pixel chart, then X-ray or swap.
 *          X-RAY   one tap on a token (or paste an address) and a traffic
 *                  light with every check spelled out.
 *          MY BAG  the connected wallet's value, today's move and profit.
 *
 * Every number, label and light explains itself on hover (the Hint below).
 * On a narrow screen (a phone held upright) the columns stack.
 *
 * Every number comes from /api/coingecko/*, which holds the key and caches
 * for the whole city. Attribution sits in the left column of every view.
 */
import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { chamferBox } from "@/ui/chamfer";
import { Bitmap, PanelTitleBar, PixelImg, RankBadge } from "@/ui/PixelIcons";
import { useButtonFeel, feelStyle } from "@/ui/useButtonFeel";
import { CG_ART, moodImage, MOOD_LINE, MOOD_WORD, moodColor, moodOf, type MoodKey } from "@/lib/coingecko/mood";
import type { CgBag, CgChart, CgCheck, CgLevel, CgMood, CgResult, CgToken, CgXray } from "@/lib/coingecko/types";

// ── Palette and type scale ──────────────────────────────────────────────
// Four text sizes only: 6 for labels, 7 for body, 9 for values, 12+ for titles.

const GECKO = "#8DC63F";
const UP = "#B7E928";
const DOWN = "#FF4D6D";
const TEXT = "#E6E6F0";
const BODY = "#C4C4D8";
const MUTED = "#9AA0B8";
const DIM = "#6A6A85";
const CARD_BG = "#12122a";
const DEEP_BG = "#0a0a1e";
const EDGE = "rgba(255,255,255,0.06)";

export const LEVEL_COLOR: Record<CgLevel, string> = {
  green: "#14f195",
  yellow: "#ffd166",
  red: "#ff4d4d",
  unknown: "#6b7280",
};

/** What the checks found, never what to do about it: nothing here may read as advice to buy or sell. */
const VERDICT_WORD: Record<CgLevel, string> = {
  green: "NO FLAGS",
  yellow: "SOME FLAGS",
  red: "RED FLAGS",
  unknown: "NOT ENOUGH DATA",
};

/** What each X-ray check means, shown on hover. */
const CHECK_HINT: Record<CgCheck["id"], string> = {
  honeypot: "A honeypot is a token you can buy but never sell.",
  mint: "Whoever holds the mint authority can print more tokens and shrink your share.",
  freeze: "A freeze authority can lock the token inside your wallet.",
  liquidity: "Money sitting in the pools, ready to trade. Little of it means big price jumps.",
  age: "How long its oldest big pool has been trading. Brand new tokens have little history to read.",
  holders: "The share held by the 10 biggest wallets. A few whales can crash the price.",
};

type Tab = "prices" | "xray" | "bag";

const TABS: { id: Tab; label: string; line: string; icon: string }[] = [
  { id: "prices", label: "PRICES", line: "Live market data", icon: `${CG_ART}/coin-front.png` },
  { id: "xray", label: "X-RAY", line: "Token checks", icon: "/assets/ui/icon_search.png" },
  { id: "bag", label: "MY BAG", line: "What you own", icon: `${CG_ART}/my-bag-backpack.png` },
];

// ── Data ────────────────────────────────────────────────────────────────

/** GET one /api/coingecko view. `path` null means "not yet", so callers can wait for an input. */
export function useCg<T>(path: string | null): { data: T | null; error: string | null; loading: boolean } {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({
    data: null, error: null, loading: !!path,
  });
  useEffect(() => {
    if (!path) { setState({ data: null, error: null, loading: false }); return; }
    let live = true;
    setState({ data: null, error: null, loading: true });
    fetch(`/api/coingecko/${path}`)
      .then((r) => r.json() as Promise<CgResult<T>>)
      .then((r) => { if (live) setState(r.ok ? { data: r.data, error: null, loading: false } : { data: null, error: r.error, loading: false }); })
      .catch(() => { if (live) setState({ data: null, error: "CoinGecko is not answering right now.", loading: false }); });
    return () => { live = false; };
  }, [path]);
  return state;
}

// ── Formatting ──────────────────────────────────────────────────────────

export function fmtPrice(n: number | null): string {
  if (n === null) return "n/a";
  if (n >= 1000) return `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  if (n >= 0.01) return `$${n.toFixed(4)}`;
  // Meme prices: keep four significant digits, no scientific notation.
  return `$${n.toPrecision(4).replace(/e.*$/, "")}`;
}

function fmtUsd(n: number | null): string {
  if (n === null) return "n/a";
  const a = Math.abs(n);
  const s = a >= 1e9 ? `${(a / 1e9).toFixed(1)}B` : a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `${(a / 1e3).toFixed(1)}K` : a.toFixed(2);
  return `${n < 0 ? "-" : ""}$${s}`;
}

function fmtPct(n: number | null): string {
  if (n === null) return "";
  return `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
}

const moveColor = (n: number | null) => (n === null ? MUTED : n >= 0 ? UP : DOWN);

// ── Panel ───────────────────────────────────────────────────────────────

export default function CoinGeckoPanel({ onClose, onSwap }: {
  onClose: () => void;
  /** Opens the swap window on this token symbol, when the city's swap can route it. */
  onSwap?: (symbol: string) => void;
}) {
  const [tab, setTab] = useState<Tab>("prices");
  const [card, setCard] = useState<CgToken | null>(null);
  const [xrayMint, setXrayMint] = useState<string | null>(null);
  const wide = useWide();

  const openXray = (mint: string) => { setXrayMint(mint); setCard(null); setTab("xray"); };
  const pick = (t: Tab) => { setTab(t); setCard(null); if (t !== "xray") setXrayMint(null); };

  const view = (
    <>
      {tab === "prices" && (card
        ? <TokenCard token={card} wide={wide} onBack={() => setCard(null)} onXray={() => openXray(card.mint)} onSwap={onSwap} />
        : <PricesView onPick={setCard} wide={wide} />)}
      {tab === "xray" && <XrayView key={xrayMint ?? "none"} initialMint={xrayMint} wide={wide} />}
      {tab === "bag" && <BagView onXray={openXray} wide={wide} />}
    </>
  );

  return (
    <div style={{ fontFamily: '"Press Start 2P", monospace', color: TEXT }}>
      <PanelTitleBar title="COINGECKO" onClose={onClose} color={GECKO} logo={<GeckoMark />} style={{ marginBottom: 12 }} />

      {wide ? (
        // Wide screens, which include a phone held sideways (the Seeker is
        // 915x412): the meter and the tabs stay on the left and only the right
        // column changes. Nothing stacks, so the window needs no scroll.
        <div style={{ display: "grid", gridTemplateColumns: "232px minmax(0, 1fr)", gap: 14, alignItems: "stretch" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <MoodMeter />
            <div style={{ height: 4 }} />
            {TABS.map((t) => <TabButton key={t.id} tab={t} active={tab === t.id} onClick={() => pick(t.id)} />)}
            <div style={{ flex: 1 }} />
            <Attribution />
          </div>
          <div style={{ minWidth: 0 }}>{view}</div>
        </div>
      ) : (
        <>
          <MoodMeter />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6, margin: "10px 0" }}>
            {TABS.map((t) => <TabButton key={t.id} tab={t} compact active={tab === t.id} onClick={() => pick(t.id)} />)}
          </div>
          {view}
          <Attribution />
        </>
      )}
    </div>
  );
}

/** Two columns from 600px up: a desktop, or any phone held sideways. */
function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 600px)");
    setWide(mq.matches);
    const on = (e: MediaQueryListEvent) => setWide(e.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

/**
 * A phone held sideways has no height to spare: there the icons stay at what
 * the rows already allow, so the window does not grow and hide the last tab.
 */
function useShort(): boolean {
  const [short, setShort] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-height: 500px)");
    const read = () => setShort(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);
  return short;
}

/** The gecko beside the window's title. */
function GeckoMark() {
  return <PixelImg src={moodImage("greed")} size={36} />;
}

/** Required by CoinGecko's attribution guide: visible, near the data, linking to CoinGecko. */
export function Attribution() {
  return (
    <div style={{ display: "flex", justifyContent: "flex-start", marginTop: 10 }}>
      <a
        href="https://www.coingecko.com/en/api"
        target="_blank" rel="noopener noreferrer"
        style={{ fontSize: 6, color: MUTED, textDecoration: "none", letterSpacing: 1, lineHeight: 1.8 }}
      >
        DATA PROVIDED BY <span style={{ color: GECKO }}>COINGECKO</span>
        <br />NOT FINANCIAL ADVICE
      </a>
    </div>
  );
}

// ── Hints ───────────────────────────────────────────────────────────────

/**
 * Explains whatever it wraps on hover (or keyboard focus): a small pixel card
 * above it, or below with `below` (for things near the window's top edge,
 * which would clip a card drawn above). `align` keeps cards at the window's
 * sides inside it.
 */
function Hint({ text, children, below, align = "center", block }: {
  text: string;
  children: React.ReactNode;
  below?: boolean;
  align?: "left" | "center" | "right";
  block?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const x: React.CSSProperties = align === "left" ? { left: 0 } : align === "right" ? { right: 0 } : { left: "50%", transform: "translateX(-50%)" };
  return (
    <span
      style={{ position: "relative", display: block ? "block" : "inline-flex", minWidth: 0 }}
      onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
    >
      {children}
      {open && (
        <span role="tooltip" style={{
          position: "absolute", zIndex: 30, ...x, ...(below ? { top: "calc(100% + 6px)" } : { bottom: "calc(100% + 6px)" }),
          width: "max-content", maxWidth: 210, padding: "8px 10px",
          background: DEEP_BG, border: `1px solid ${GECKO}`, boxShadow: "0 4px 0 rgba(0,0,0,0.5)",
          fontSize: 7, lineHeight: 1.8, color: TEXT, textAlign: "left", whiteSpace: "normal",
          pointerEvents: "none", letterSpacing: 0, fontWeight: "normal",
        }}>
          {text}
        </span>
      )}
    </span>
  );
}

/** A small "?" that carries a hint, for labels that are not buttons. */
function Why({ text, below, align }: { text: string; below?: boolean; align?: "left" | "center" | "right" }) {
  return (
    <Hint text={text} below={below} align={align}>
      <span tabIndex={0} style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center", width: 13, height: 13,
        fontSize: 6, color: DEEP_BG, background: MUTED, cursor: "help", flexShrink: 0,
        clipPath: "polygon(25% 0, 75% 0, 100% 25%, 100% 75%, 75% 100%, 25% 100%, 0 75%, 0 25%)",
      }}>?</span>
    </Hint>
  );
}

// ── Mood Meter ──────────────────────────────────────────────────────────

/**
 * Fear and greed as a little machine: a needle gauge drawn in pixel blocks,
 * a face that reacts to the reading, the word, a one-line read of it, and
 * the week as a row of pixel bars.
 */
function MoodMeter() {
  const { data } = useCg<CgMood>("mood");
  if (!data) {
    return <div style={chamferBox(8, { background: CARD_BG, border: `1px solid ${EDGE}`, height: 150 })} />;
  }
  const key = moodOf(data.sentiment, data.value);
  const color = moodColor(data.value);
  const prev = data.week.length > 1 ? data.week[data.week.length - 2] : null;
  const delta = prev === null ? null : data.value - prev;

  return (
    <div style={chamferBox(8, {
      background: `linear-gradient(180deg, ${color}1c, ${CARD_BG} 70%)`, border: `1px solid ${color}55`, padding: "10px 12px",
    })}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
        <span style={{ fontSize: 7, color: MUTED, letterSpacing: 1 }}>MOOD METER</span>
        <Why below align="right" text="CoinGecko's Fear and Greed index, from 0 to 100. Low means fear, high means greed. It reads how traders feel, not where prices go." />
      </div>

      <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
        <Gauge value={data.value} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, paddingBottom: 2 }}>
          <MoodFace mood={key} />
          <span style={{ fontSize: 14, color, textShadow: `0 0 8px ${color}88` }}>{data.value}</span>
        </div>
      </div>

      <div style={{ fontSize: 10, color, marginTop: 8, letterSpacing: 1 }}>{MOOD_WORD[key]}</div>
      <div style={{ fontSize: 6, color: BODY, lineHeight: 1.8, marginTop: 5 }}>{MOOD_LINE[key]}</div>

      {data.week.length > 1 && (
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: 8 }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 22 }}>
            {data.week.map((v, i) => (
              <Hint key={i} text={`${i === data.week.length - 1 ? "Today" : `${data.week.length - 1 - i} day${data.week.length - 1 - i > 1 ? "s" : ""} ago`}: ${v}`}>
                <span style={{ width: 7, height: Math.max(3, Math.round((v / 100) * 22)), background: moodColor(v), opacity: i === data.week.length - 1 ? 1 : 0.65 }} />
              </Hint>
            ))}
          </div>
          {delta !== null && delta !== 0 && (
            <span style={{ fontSize: 6, color: delta > 0 ? UP : DOWN }}>
              {delta > 0 ? "+" : ""}{delta} SINCE YESTERDAY
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** A half-dial of 20 pixel blocks, fear red on the left to greed green on the right, with a needle. */
function Gauge({ value }: { value: number }) {
  const cx = 50, cy = 50;
  const blocks = Array.from({ length: 20 }, (_, i) => {
    const a = Math.PI - ((i + 0.5) / 20) * Math.PI;
    return { x: cx + Math.cos(a) * 40, y: cy - Math.sin(a) * 40, v: i * 5 + 2.5 };
  });
  const na = Math.PI - (Math.min(100, Math.max(0, value)) / 100) * Math.PI;
  const needle = Array.from({ length: 8 }, (_, k) => ({
    x: cx + Math.cos(na) * (6 + k * 4), y: cy - Math.sin(na) * (6 + k * 4),
  }));
  return (
    <svg viewBox="0 0 100 56" style={{ width: 132, height: "auto", display: "block", flexShrink: 0 }} shapeRendering="crispEdges">
      {blocks.map((b, i) => (
        <rect key={i} x={Math.round(b.x - 3)} y={Math.round(b.y - 3)} width={6} height={6}
          fill={moodColor(b.v)} opacity={b.v <= value ? 1 : 0.22} />
      ))}
      {needle.map((p, i) => <rect key={i} x={Math.round(p.x - 1.5)} y={Math.round(p.y - 1.5)} width={3} height={3} fill="#ffffff" />)}
      <rect x={cx - 4} y={cy - 4} width={8} height={8} fill="#ffffff" />
      <rect x={cx - 2} y={cy - 2} width={4} height={4} fill={DEEP_BG} />
    </svg>
  );
}

function MoodFace({ mood }: { mood: MoodKey }) {
  return <PixelImg src={moodImage(mood)} size={useShort() ? 42 : 48} />;
}

// ── Shared view parts ───────────────────────────────────────────────────

/** The big title every view opens with: icon, name, and one plain line. */
function ViewTitle({ icon, title, line, right }: { icon: string; title: string; line: string; right?: React.ReactNode }) {
  const short = useShort();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
      <PixelImg src={icon} size={short ? 26 : 32} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, color: TEXT, letterSpacing: 2 }}>{title}</div>
        <div style={{ fontSize: 7, color: MUTED, marginTop: 6 }}>{line}</div>
      </div>
      {right}
    </div>
  );
}

function SectionLabel({ children, hint, icon }: { children: React.ReactNode; hint?: string; icon?: string }) {
  const short = useShort();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, margin: "2px 0 7px" }}>
      {icon ? <PixelImg src={icon} size={short ? 16 : 24} /> : <span style={{ width: 4, height: 8, background: GECKO }} />}
      <span style={{ fontSize: 8, color: GECKO, letterSpacing: 1 }}>{children}</span>
      {hint && <Why text={hint} align="left" below />}
    </div>
  );
}

function TokenImg({ src, size }: { src: string | null; size: number }) {
  if (!src) return <PixelImg src={`${CG_ART}/coin-front.png`} size={size} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={size} height={size} style={{ width: size, height: size, flexShrink: 0, imageRendering: "pixelated" }} />;
}

function Note({ children, warn }: { children: React.ReactNode; warn?: boolean }) {
  return <div style={{ fontSize: 7, color: warn ? "#ff8c42" : MUTED, lineHeight: 1.8, marginTop: 10 }}>{children}</div>;
}

/** A 24h move as a colored chip with an arrow. */
function MoveChip({ n }: { n: number | null }) {
  const short = useShort();
  if (n === null) return null;
  const color = moveColor(n);
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0,
      fontSize: 7, color, background: `${color}1f`, padding: "4px 5px",
    }}>
      <PixelImg src={`${CG_ART}/arrow-${n >= 0 ? "up" : "down"}.png`} size={short ? 12 : 16} />
      {Math.abs(n).toFixed(1)}%
    </span>
  );
}

function Stat({ label, value, hint, color = TEXT, align }: { label: string; value: string; hint: string; color?: string; align?: "left" | "center" | "right" }) {
  return (
    <Hint text={hint} block align={align}>
      <div style={chamferBox(8, { background: CARD_BG, border: `1px solid ${EDGE}`, padding: "9px 10px", cursor: "help" })}>
        <div style={{ fontSize: 6, color: MUTED, marginBottom: 7 }}>{label}</div>
        <div style={{ fontSize: 9, color, fontFamily: "monospace" }}>{value}</div>
      </div>
    </Hint>
  );
}

function TabButton({ tab, active, compact, onClick }: { tab: typeof TABS[number]; active: boolean; compact?: boolean; onClick: () => void }) {
  const feel = useButtonFeel();
  const short = useShort();
  return (
    <button onClick={onClick} {...feel.handlers} style={chamferBox(6, {
      display: "flex", flexDirection: compact ? "column" : "row", alignItems: "center", gap: compact ? 6 : 10,
      padding: compact ? "9px 0 8px" : "9px 12px", minHeight: 40, fontFamily: "inherit", cursor: "pointer", textAlign: "left",
      background: active ? GECKO : CARD_BG, color: active ? DEEP_BG : BODY,
      border: active ? "none" : `1px solid ${EDGE}`,
      ...feelStyle(feel),
    })}>
      <PixelImg src={tab.icon} size={compact || short ? 24 : 32} style={{ opacity: active ? 1 : 0.7 }} />
      <span style={{ display: "flex", flexDirection: "column", gap: 5 }}>
        <span style={{ fontSize: compact ? 7 : 9, letterSpacing: 1 }}>{tab.label}</span>
        {!compact && <span style={{ fontSize: 6, color: active ? "#1f3a10" : MUTED }}>{tab.line}</span>}
      </span>
      {!compact && active && <span style={{ marginLeft: "auto", fontSize: 8 }}>▸</span>}
    </button>
  );
}

function BigButton({ color, disabled, onClick, children }: { color: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  const feel = useButtonFeel();
  return (
    <button
      onClick={onClick} disabled={disabled}
      {...feel.handlers}
      style={chamferBox(8, {
        width: "100%", padding: "12px 0", fontFamily: "inherit", fontSize: 8, letterSpacing: 1,
        color: disabled ? "#666677" : color === GECKO ? DEEP_BG : "#fff",
        background: color, border: "none", cursor: disabled ? "default" : "pointer",
        ...(disabled ? null : feelStyle(feel)),
      })}
    >
      {children}
    </button>
  );
}

// ── Prices ──────────────────────────────────────────────────────────────

function PricesView({ onPick, wide }: { onPick: (t: CgToken) => void; wide: boolean }) {
  const board = useCg<CgToken[]>("board");
  const hot = useCg<CgToken[]>("trending");
  // The strongest move on the board sets the scale of every tile's bar.
  const maxMove = Math.max(1, ...(board.data ?? []).map((t) => Math.abs(t.change24h ?? 0)));

  return (
    <div>
      <ViewTitle icon={`${CG_ART}/coin-front.png`} title="PRICES" line="Tap any token for its chart and its X-ray." />

      {hot.data && hot.data.length > 0 && (
        <>
          <SectionLabel hint="The Solana tokens people are trading most right now, ranked by GeckoTerminal." icon={`${CG_ART}/hot-today-fire.png`}>TRENDING</SectionLabel>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6, marginBottom: 10, alignItems: "end" }}>
            {/* Podium order: 2nd, 1st, 3rd, with the winner standing tallest. */}
            {[1, 0, 2].map((i) => hot.data![i]).filter(Boolean).map((t) => {
              const rank = hot.data!.indexOf(t) + 1;
              const first = rank === 1;
              return (
                <button key={t.mint} onClick={() => onPick(t)} style={chamferBox(8, {
                  background: first ? "linear-gradient(180deg, rgba(255,215,0,0.14), #12122a 70%)" : CARD_BG,
                  border: `1px solid ${first ? "#FFD70077" : EDGE}`,
                  padding: first ? "10px 8px" : "7px 8px", cursor: "pointer", fontFamily: "inherit", minWidth: 0,
                  display: "flex", alignItems: "center", gap: 8,
                })}>
                  <RankBadge rank={rank} size={first ? 18 : 15} />
                  <TokenImg src={t.image} size={first ? 26 : 22} />
                  <span style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0, alignItems: "flex-start" }}>
                    <span style={{ fontSize: first ? 9 : 8, color: TEXT, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.symbol}</span>
                    <MoveChip n={t.change24h} />
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}

      <SectionLabel hint="The main Solana tokens. The bar under each shows how big today's move is next to the biggest mover on the board.">SOLANA BOARD</SectionLabel>
      {board.loading && <Note>Reading the board…</Note>}
      {board.error && <Note warn>{board.error}</Note>}
      {/* Tiles, not rows: ten tokens fit in three short rows instead of a long list. */}
      <div style={{ display: "grid", gridTemplateColumns: wide ? "repeat(auto-fill, minmax(116px, 1fr))" : "repeat(2, minmax(0, 1fr))", gap: 5 }}>
        {board.data?.map((t) => {
          const move = t.change24h ?? 0;
          return (
            <button key={t.mint} onClick={() => onPick(t)} style={chamferBox(8, {
              display: "flex", flexDirection: "column", gap: 7, minWidth: 0, minHeight: 44,
              background: CARD_BG, border: `1px solid ${EDGE}`, padding: "8px 9px",
              cursor: "pointer", fontFamily: "inherit", textAlign: "left",
            })}>
              <div style={{ display: "flex", alignItems: "center", gap: 7, width: "100%" }}>
                <TokenImg src={t.image} size={18} />
                <span style={{ fontSize: 8, color: TEXT, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.symbol}</span>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", width: "100%", gap: 4 }}>
                <span style={{ fontSize: 7, color: BODY, fontFamily: "monospace" }}>{fmtPrice(t.price)}</span>
                <span style={{ fontSize: 7, color: moveColor(t.change24h) }}>{fmtPct(t.change24h)}</span>
              </div>
              <div style={{ height: 3, background: "#1c1c33", width: "100%" }}>
                <div style={{ height: 3, width: `${(Math.abs(move) / maxMove) * 100}%`, background: moveColor(t.change24h) }} />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function TokenCard({ token, wide, onBack, onXray, onSwap }: {
  token: CgToken;
  wide: boolean;
  onBack: () => void;
  onXray: () => void;
  onSwap?: (symbol: string) => void;
}) {
  const chart = useCg<CgChart>(`chart?mint=${token.mint}`);
  const canSwap = !!onSwap && SWAPPABLE.has(token.symbol);
  const closes = chart.data?.closes ?? [];
  const week = closes.length > 1 ? ((closes[closes.length - 1] - closes[0]) / closes[0]) * 100 : null;

  return (
    <div>
      <button onClick={onBack} style={{ background: "none", border: "none", color: MUTED, fontSize: 7, fontFamily: "inherit", cursor: "pointer", padding: "4px 0", marginBottom: 8 }}>
        ‹ ALL PRICES
      </button>
      <div style={{ display: "grid", gridTemplateColumns: wide ? "minmax(0, 1fr) 168px" : "1fr", gap: 8 }}>
        <div style={chamferBox(10, { background: CARD_BG, border: `1px solid ${moveColor(token.change24h)}44`, padding: 12 })}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <TokenImg src={token.image} size={30} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 13, color: TEXT, letterSpacing: 1 }}>{token.symbol}</div>
              <div style={{ fontSize: 6, color: MUTED, marginTop: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{token.name}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 11, color: TEXT, fontFamily: "monospace" }}>{fmtPrice(token.price)}</div>
              <div style={{ marginTop: 6 }}><MoveChip n={token.change24h} /></div>
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            {closes.length > 1
              ? <PixelChart closes={closes} />
              : <div style={{ height: 90, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 7, color: DIM, background: DEEP_BG }}>
                  {chart.loading ? "DRAWING…" : "NO CHART YET"}
                </div>}
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 6, color: MUTED, marginTop: 6 }}>
              <span>LAST 7 DAYS</span>
              {week !== null && <span style={{ color: moveColor(week) }}>{fmtPct(week)} THIS WEEK</span>}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <Stat label="READY TO TRADE" value={fmtUsd(token.liquidity)} align="right"
            hint="Liquidity: money in the pools, ready to trade. More of it means steadier prices." />
          <Stat label="TRADED TODAY" value={fmtUsd(token.volume24h)} align="right"
            hint="Volume: how much of it was bought and sold in the last 24 hours." />
          <Stat label="MARKET CAP" value={fmtUsd(token.marketCap)} align="right"
            hint="The price times every token out there. A rough size of the project." />
          <div style={{ flex: 1 }} />
          <BigButton color="#3a3a66" onClick={onXray}>X-RAY IT</BigButton>
          {canSwap && <BigButton color={GECKO} onClick={() => onSwap!(token.symbol)}>SWAP</BigButton>}
        </div>
      </div>
    </div>
  );
}

/** Symbols the city's swap window can route today (jupiterSwap.ts TOKEN_LIST). */
const SWAPPABLE = new Set(["SOL", "USDC", "USDT", "JUP", "BONK", "SKR", "NECTAR", "BRS"]);

/** The 7-day line drawn on a coarse grid, so it reads as pixel art rather than a smooth chart. */
function PixelChart({ closes }: { closes: number[] }) {
  const W = 72, H = 24;
  const min = Math.min(...closes), max = Math.max(...closes);
  const span = max - min || 1;
  const up = closes[closes.length - 1] >= closes[0];
  const color = up ? UP : DOWN;
  // Sample the line at every column, then fill the gap between neighbours so it stays connected.
  const ys: number[] = [];
  for (let x = 0; x < W; x++) {
    const f = (x / (W - 1)) * (closes.length - 1);
    const i = Math.floor(f), t = f - i;
    const v = closes[i] + ((closes[Math.min(i + 1, closes.length - 1)] - closes[i]) * t);
    ys.push(H - 1 - Math.round(((v - min) / span) * (H - 1)));
  }
  const cells: { x: number; y: number }[] = [];
  ys.forEach((y, x) => {
    const prev = x > 0 ? ys[x - 1] : y;
    for (let yy = Math.min(prev, y); yy <= Math.max(prev, y); yy++) cells.push({ x, y: yy });
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={90} preserveAspectRatio="none" shapeRendering="crispEdges" style={{ display: "block", background: DEEP_BG }}>
      {/* A faint fill under the line, then the line. */}
      {ys.map((y, x) => <rect key={`f${x}`} x={x} y={y} width={1} height={H - y} fill={color} opacity={0.12} />)}
      {cells.map((c, i) => <rect key={i} x={c.x} y={c.y} width={1} height={1} fill={color} />)}
    </svg>
  );
}

// ── X-ray ───────────────────────────────────────────────────────────────

function XrayView({ initialMint, wide }: { initialMint: string | null; wide: boolean }) {
  const [input, setInput] = useState(initialMint ?? "");
  const [mint, setMint] = useState<string | null>(initialMint);
  const xray = useCg<CgXray>(mint ? `xray?mint=${mint}` : null);
  const board = useCg<CgToken[]>("board");
  const hot = useCg<CgToken[]>("trending");
  // One tap to X-ray what is hot or on the board, no address to paste.
  const picks = [...(hot.data ?? []).slice(0, 5), ...(board.data ?? []).filter((t) => !NO_XRAY.has(t.symbol)).slice(0, 5)];
  const go = (m: string) => { setInput(m); setMint(m); };
  const reset = () => { setMint(null); setInput(""); };

  return (
    <div>
      <ViewTitle
        icon="/assets/ui/icon_search.png" title="X-RAY" line="A token's public data, read for you."
        right={xray.data ? <button onClick={reset} style={chamferBox(5, { padding: "8px 10px", border: `1px solid ${EDGE}`, background: CARD_BG, color: BODY, fontFamily: "inherit", fontSize: 7, cursor: "pointer" })}>SCAN ANOTHER</button> : <Legend />}
      />

      {!xray.data && (
        <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
          {wide && (
            <div style={chamferBox(10, { background: CARD_BG, border: `1px solid ${EDGE}`, padding: "14px 16px", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 })}>
              <TrafficLight level="unknown" size={14} cycle={!xray.loading} />
              <span style={{ fontSize: 6, color: MUTED }}>{xray.loading ? "SCANNING" : "READY"}</span>
            </div>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <SectionLabel>PICK A TOKEN</SectionLabel>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 10 }}>
              {picks.map((t) => (
                <button key={t.mint} onClick={() => go(t.mint)} style={chamferBox(5, {
                  display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 9px", minHeight: 30,
                  background: mint === t.mint ? `${GECKO}33` : CARD_BG, border: `1px solid ${mint === t.mint ? GECKO : EDGE}`,
                  color: TEXT, fontFamily: "inherit", fontSize: 7, cursor: "pointer",
                })}>
                  <TokenImg src={t.image} size={14} />{t.symbol}
                </button>
              ))}
            </div>
            <SectionLabel>OR PASTE ITS ADDRESS</SectionLabel>
            <div style={chamferBox(8, { display: "flex", gap: 6, alignItems: "center", background: CARD_BG, border: `1px solid ${EDGE}`, padding: "6px 6px 6px 12px" })}>
              <input
                type="text" value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && input.trim()) setMint(input.trim()); }}
                placeholder="Token address…"
                style={{ background: "transparent", color: TEXT, border: "none", fontSize: 8, fontFamily: "monospace", flex: 1, minWidth: 0, outline: "none" }}
              />
              <button
                disabled={!input.trim() || xray.loading} onClick={() => setMint(input.trim())}
                style={chamferBox(5, { padding: "9px 12px", border: "none", fontFamily: "inherit", fontSize: 7, cursor: "pointer", background: input.trim() ? GECKO : "#2a2a4a", color: DEEP_BG })}
              >
                {xray.loading ? "…" : "SCAN"}
              </button>
            </div>
            {xray.error && <Note warn>{xray.error}</Note>}
          </div>
        </div>
      )}

      {xray.data && <XrayResult xray={xray.data} wide={wide} />}
    </div>
  );
}

/** The three lights and what they mean, in one row. */
function Legend() {
  return (
    <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
      {(["green", "yellow", "red"] as CgLevel[]).map((l) => (
        <span key={l} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 6, color: MUTED }}>
          <span style={{ width: 6, height: 6, background: LEVEL_COLOR[l] }} />
          {l === "green" ? "CLEAR" : l === "yellow" ? "FLAGS" : "ALERT"}
        </span>
      ))}
    </span>
  );
}

/**
 * Each check's icon. The padlock is shut when the authority has been given up
 * and open while someone still holds it; the colour of the card says the rest.
 */
function checkIcon(c: CgCheck): string {
  const name: Record<CgCheck["id"], string> = {
    honeypot: "coin-front",
    mint: c.level === "green" ? "padlock-closed" : "padlock-open",
    freeze: c.level === "green" ? "padlock-closed" : "padlock-open",
    liquidity: "liquidity-drop",
    age: "pool-age-hourglass",
    holders: "top-holders-pie",
  };
  return `${CG_ART}/${name[c.id]}.png`;
}

/** The traffic light and its checks. Exported for the swap window's pre-trade check (`compact`). */
export function XrayResult({ xray, compact, wide }: { xray: CgXray; compact?: boolean; wide?: boolean }) {
  const color = LEVEL_COLOR[xray.verdict];
  const cols = compact ? "1fr" : wide ? "repeat(3, minmax(0, 1fr))" : "1fr 1fr";
  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: !compact && wide ? "minmax(0, 1fr) 200px" : "1fr", gap: 6 }}>
        <div style={chamferBox(10, {
          background: `linear-gradient(90deg, ${color}2a, ${CARD_BG} 65%)`, border: `1px solid ${color}88`,
          padding: compact ? 10 : 12, display: "flex", alignItems: "center", gap: 12,
        })}>
          <TrafficLight level={xray.verdict} size={compact ? 9 : 11} />
          <TokenImg src={xray.image} size={compact ? 20 : 28} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 8, color: BODY }}>{xray.symbol || "UNNAMED"}{xray.verified ? " ✓" : ""}</div>
            <div style={{ fontSize: compact ? 10 : 14, color, marginTop: 8, letterSpacing: 1, textShadow: `0 0 8px ${color}66` }}>{VERDICT_WORD[xray.verdict]}</div>
          </div>
        </div>
        {xray.gtScore !== null && <TrustScore score={xray.gtScore} stacked={!compact && wide} />}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: cols, gap: 5, marginTop: 6 }}>
        {xray.checks.map((c) => (
          <Hint key={c.id} text={CHECK_HINT[c.id]} block>
            <div style={chamferBox(8, {
              display: "flex", alignItems: "flex-start", gap: 8, height: "100%", boxSizing: "border-box", cursor: "help",
              background: CARD_BG, border: `1px solid ${LEVEL_COLOR[c.level]}44`, padding: compact ? "7px 9px" : "9px 10px",
            })}>
              <PixelImg src={checkIcon(c)} size={compact ? 24 : 32} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 7, color: LEVEL_COLOR[c.level], letterSpacing: 1 }}>{c.label}</div>
                <div style={{ fontSize: 7, color: BODY, lineHeight: 1.7, marginTop: 5 }}>{c.line}</div>
              </div>
            </div>
          </Hint>
        ))}
      </div>
    </div>
  );
}

/** GeckoTerminal's trust score as ten pixel blocks. */
function TrustScore({ score, stacked }: { score: number; stacked?: boolean }) {
  const lit = Math.round(score / 10);
  const color = score >= 70 ? LEVEL_COLOR.green : score >= 40 ? LEVEL_COLOR.yellow : LEVEL_COLOR.red;
  const blocks = (
    <div style={{ display: "flex", gap: 2, flex: 1 }}>
      {Array.from({ length: 10 }, (_, i) => <span key={i} style={{ flex: 1, height: 9, background: i < lit ? color : "#1c1c33" }} />)}
    </div>
  );
  return (
    <Hint block align="right" text="GeckoTerminal's own score, 0 to 100: it weighs the pools, the trading, the age, the info and the holders.">
      <div style={chamferBox(8, {
        display: "flex", flexDirection: stacked ? "column" : "row", alignItems: stacked ? "stretch" : "center", justifyContent: "center",
        gap: stacked ? 9 : 10, height: "100%", boxSizing: "border-box", background: CARD_BG, border: `1px solid ${EDGE}`, padding: "9px 10px", cursor: "help",
      })}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
          <span style={{ fontSize: 6, color: MUTED }}>GT SCORE</span>
          {stacked && <span style={{ fontSize: 12, color }}>{Math.round(score)}</span>}
        </div>
        {blocks}
        {!stacked && <span style={{ fontSize: 9, color, width: 24, textAlign: "right" }}>{Math.round(score)}</span>}
      </div>
    </Hint>
  );
}

/** Blue chips the city trades against: an X-ray of them only teaches players to ignore the light. */
const NO_XRAY = new Set(["SOL", "USDC", "USDT"]);

/**
 * The X-ray in one line, for a swap window's "To" box: the token's light shows
 * next to it, and a tap opens every check. Sol City mounts it under its Jupiter
 * swap form. Pass null for tokens with nothing to scan (SOL, stablecoins).
 */
export function SwapXray({ mint }: { mint: string | null }) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [mint]);
  const xray = useCg<CgXray>(mint ? `xray?mint=${mint}` : null);
  if (!mint || !xray.data) return null;

  const x = xray.data;
  const color = LEVEL_COLOR[x.verdict];
  // The line that decided the light: the worst check, or the first when all are fine.
  const worst = x.checks.find((c) => c.level === x.verdict) ?? x.checks[0];
  return (
    <div style={{ marginTop: 8 }}>
      <button onClick={() => setOpen(!open)} style={chamferBox(8, {
        display: "flex", alignItems: "center", gap: 10, width: "100%",
        background: CARD_BG, border: `1px solid ${color}55`, padding: "8px 10px",
        cursor: "pointer", fontFamily: '"Press Start 2P", monospace', textAlign: "left",
      })}>
        <TrafficLight level={x.verdict} size={6} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 7, color }}>{x.symbol} X-RAY: {VERDICT_WORD[x.verdict]}</div>
          {worst && <div style={{ fontSize: 6, color: MUTED, marginTop: 5, lineHeight: 1.5 }}>{worst.line}</div>}
        </div>
        <span style={{ fontSize: 7, color: DIM }}>{open ? "▲" : "▼"}</span>
      </button>
      {open && <div style={{ marginTop: 6 }}><XrayResult xray={x} compact /></div>}
      <div style={{ fontSize: 6, color: DIM, textAlign: "right", marginTop: 4 }}>
        ON-CHAIN DATA BY <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer" style={{ color: GECKO, textDecoration: "none" }}>COINGECKO</a>. NOT FINANCIAL ADVICE
      </div>
    </div>
  );
}

/** The traffic light. `cycle`: no answer yet, so the lamps take turns. */
function TrafficLight({ level, size, cycle }: { level: CgLevel; size: number; cycle?: boolean }) {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!cycle) return;
    const id = setInterval(() => setTurn((t) => (t + 1) % 3), 500);
    return () => clearInterval(id);
  }, [cycle]);
  const on = cycle ? (["red", "yellow", "green"] as const)[turn] : level;
  const shown = on === "unknown" ? "off" : on;
  const box = size >= 9 ? 64 : 48;
  // Every state sits in the same place, already loaded, and only the lit one is
  // visible: the housing never moves, not even while the next image arrives.
  return (
    <span style={{ position: "relative", width: box, height: box, flexShrink: 0 }}>
      {["off", "red", "yellow", "green"].map((s) => (
        <PixelImg key={s} src={`${CG_ART}/traffic-${s}.png`} size={box} style={{ position: "absolute", left: 0, top: 0, opacity: s === shown ? 1 : 0 }} />
      ))}
    </span>
  );
}

// ── My bag ──────────────────────────────────────────────────────────────

function BagView({ onXray, wide }: { onXray: (mint: string) => void; wide: boolean }) {
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const wallet = publicKey?.toBase58() ?? null;
  const bag = useCg<CgBag>(wallet ? `bag?wallet=${wallet}` : null);
  const title = <ViewTitle icon={`${CG_ART}/my-bag-backpack.png`} title="MY BAG" line="What your wallet is worth today. Only you see it." />;

  if (!wallet) {
    return (
      <div>
        {title}
        <div style={chamferBox(10, { background: CARD_BG, border: `1px solid ${EDGE}`, padding: 18, textAlign: "center" })}>
          <PixelImg src={`${CG_ART}/my-bag-backpack.png`} size={64} />
          <Note>Connect a wallet to see what your bag is worth.</Note>
          <div style={{ marginTop: 12, maxWidth: 220, marginInline: "auto" }}><BigButton color={GECKO} onClick={() => setVisible(true)}>CONNECT</BigButton></div>
        </div>
      </div>
    );
  }
  if (bag.loading) return <div>{title}<Note>Counting your bag…</Note></div>;
  if (bag.error) return <div>{title}<Note warn>{bag.error}</Note></div>;
  if (!bag.data) return title;

  const b = bag.data;
  const total = b.totalValue || 1;
  const showPnl = b.realizedPnl !== null || b.unrealizedPnl !== null;
  return (
    <div>
      {title}
      <div style={{ display: "grid", gridTemplateColumns: wide && showPnl ? "minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 1fr)" : "1fr", gap: 6 }}>
        <div style={chamferBox(10, { background: `linear-gradient(90deg, ${GECKO}22, ${CARD_BG} 70%)`, border: `1px solid ${GECKO}55`, padding: "10px 12px" })}>
          <div style={{ fontSize: 6, color: MUTED }}>YOUR BAG IS WORTH</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 15, color: TEXT }}>{fmtUsd(b.totalValue)}</span>
            {b.change24hUsd !== null && (
              <Hint text="How much your tokens gained or lost in the last 24 hours, at today's prices.">
                <span style={{ fontSize: 7, color: moveColor(b.change24hUsd), cursor: "help" }}>
                  {b.change24hUsd >= 0 ? "+" : "-"}{fmtUsd(Math.abs(b.change24hUsd))} TODAY
                </span>
              </Hint>
            )}
          </div>
        </div>
        {showPnl && (
          <>
            <Stat label="CASHED OUT" value={fmtUsd(b.realizedPnl)} color={moveColor(b.realizedPnl)}
              hint="Profit or loss on tokens you already sold." />
            <Stat label="ON PAPER" value={fmtUsd(b.unrealizedPnl)} color={moveColor(b.unrealizedPnl)} align="right"
              hint="Profit or loss on what you still hold, if you sold it at today's price." />
          </>
        )}
      </div>

      {b.items.length === 0 && <Note>Nothing CoinGecko can price in this wallet yet.</Note>}
      {b.items.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <SectionLabel hint="Your biggest holdings. The bar shows each one's share of the bag. Tap one to X-ray it.">WHAT YOU HOLD</SectionLabel>
          {/* Three per row on a wide window, so twelve fit without a scroll. */}
          <div style={{ display: "grid", gridTemplateColumns: wide ? "repeat(auto-fill, minmax(130px, 1fr))" : "1fr 1fr", gap: 5 }}>
            {b.items.map((it) => {
              const canScan = !NO_XRAY.has(it.symbol) && it.mint.length > 32;
              return (
                <button key={it.mint} disabled={!canScan} onClick={() => onXray(it.mint)} style={chamferBox(8, {
                  display: "block", width: "100%", minWidth: 0, textAlign: "left",
                  background: CARD_BG, border: `1px solid ${EDGE}`, padding: "8px 10px",
                  fontFamily: "inherit", cursor: canScan ? "pointer" : "default",
                })}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 8, color: TEXT, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.symbol || "?"}</span>
                    <span style={{ fontSize: 6, color: moveColor(it.change24h) }}>{fmtPct(it.change24h)}</span>
                  </div>
                  <div style={{ fontSize: 8, color: BODY, fontFamily: "monospace", marginTop: 7 }}>{fmtUsd(it.value)}</div>
                  <div style={{ height: 3, marginTop: 7, background: "#1c1c33" }}>
                    <div style={{ height: 3, width: `${Math.max(1, (it.value / total) * 100)}%`, background: GECKO }} />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
