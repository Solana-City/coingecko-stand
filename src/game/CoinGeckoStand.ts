/**
 * The CoinGecko building's live screens.
 *
 * The art ships with black screens; this paints CoinGecko data into them, one
 * feature per screen:
 *
 *   TICKER   upper wide band   every board price, scrolling left
 *   HOT      lower wide band   hot today on Solana, scrolling right
 *   MOOD     small centre      the fear and greed face (it blinks) and score
 *   MOVERS   tall left         the board's biggest movers, one card at a time
 *   X-RAY    oval right        the traffic light of each hot token, in turn
 *
 * The screens are found in the building's own pixels, and each painting is
 * clipped to the shape of its screen. Each screen is one canvas texture painted at the camera zoom, so one art pixel is one screen
 * pixel block and text stays crisp. Data is fetched only while the building is
 * on camera, from /api/coingecko, which caches for the whole city.
 */
import * as Phaser from "phaser";
import { CG_ART, MOOD_WORD, moodColor, moodImage, moodOf, type MoodKey } from "@/lib/coingecko/mood";
import type { CgLevel, CgMood, CgResult, CgToken, CgXray } from "@/lib/coingecko/types";

/** A pixel inside each screen, in art pixels from the top left of the building. */
const SEEDS = {
  ticker: [190, 142],
  hot: [190, 170],
  left: [40, 170],
  mood: [192, 203],
  right: [343, 170],
} as const;

type ScreenName = keyof typeof SEEDS;

const MOODS: MoodKey[] = ["extreme_fear", "fear", "neutral", "greed", "extreme_greed"];
/** The art the screens draw with, by texture key. */
const ART: Record<string, string> = Object.fromEntries([
  ...MOODS.map((m) => [`cg-mood-${m}`, moodImage(m)]),
  ...["arrow-up", "arrow-down", "traffic-off", "traffic-green", "traffic-yellow", "traffic-red"].map((n) => [`cg-${n}`, `${CG_ART}/${n}.png`]),
]);

const PAGE_MS = 5000;
/** How long the mood screen shows the face, then its "FEAR & GREED" label. */
const MOOD_FACE_MS = 6000;
const MOOD_LABEL_MS = 2500;
const TICKER_SPEED = 22;
const HOT_SPEED = 14;
const REFRESH_MS = 60_000;

const FONT = '"Press Start 2P", monospace';
const GECKO = "#8DC63F";
const UP = "#14F195";
const DOWN = "#FF4D6D";
const FLAT = "#9AA4B2";
const HOT_ORANGE = "#FF8C42";
const SCREEN_BG = "#07140c";
const LEVEL: Record<CgLevel, string> = { green: "#14f195", yellow: "#ffd166", red: "#ff4d4d", unknown: "#6b7280" };
/** Short enough for the narrow right screen. */
const VERDICT: Record<CgLevel, string> = { green: "CLEAR", yellow: "FLAGS", red: "ALERT", unknown: "N/A" };

type Rect = { x: number; y: number; w: number; h: number };
/** A screen in world pixels, and which of its pixels are glass. */
type Screen = Rect & { mask: HTMLCanvasElement };
export type CoinGeckoScreens = Rect & { screens: Record<ScreenName, Screen> };

let seq = 0;

/** Finds the screens on the building: the black pixels connected to each seed. */
export function readCoinGeckoScreens(building: Phaser.GameObjects.Image): CoinGeckoScreens | null {
  const source = building.texture.getSourceImage() as HTMLImageElement;
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const read = canvas.getContext("2d", { willReadFrequently: true });
  if (!read) return null;
  read.drawImage(source, 0, 0);
  const { data, width, height } = read.getImageData(0, 0, canvas.width, canvas.height);
  const art = { data, width, height, x: building.x, y: building.y };
  const dark = (k: number) => art.data[k * 4 + 3] > 0 && Math.max(art.data[k * 4], art.data[k * 4 + 1], art.data[k * 4 + 2]) < 12;
  const screens = {} as Record<ScreenName, Screen>;
  for (const name of Object.keys(SEEDS) as ScreenName[]) {
    const [sx, sy] = SEEDS[name];
    const start = sy * art.width + sx;
    if (!dark(start)) {
      console.warn(`[CoinGecko] no screen at the "${name}" seed; the building's art has changed`);
      return null;
    }
    const glass = new Set([start]);
    const queue = [start];
    while (queue.length) {
      const k = queue.pop()!;
      const x = k % art.width;
      for (const n of [x > 0 ? k - 1 : -1, x < art.width - 1 ? k + 1 : -1, k - art.width, k + art.width]) {
        if (n < 0 || n >= art.width * art.height || glass.has(n) || !dark(n)) continue;
        glass.add(n);
        queue.push(n);
      }
    }
    const xs = [...glass].map((k) => k % art.width), ys = [...glass].map((k) => Math.floor(k / art.width));
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    const mask = document.createElement("canvas");
    mask.width = Math.max(...xs) - x0 + 1;
    mask.height = Math.max(...ys) - y0 + 1;
    const ctx = mask.getContext("2d");
    if (!ctx) return null;
    for (const k of glass) ctx.fillRect((k % art.width) - x0, Math.floor(k / art.width) - y0, 1, 1);
    screens[name] = { x: art.x + x0, y: art.y + y0, w: mask.width, h: mask.height, mask };
  }
  return { x: art.x, y: art.y, w: art.width, h: art.height, screens };
}

/** One canvas texture shown at an art rectangle's size, repainted at the camera's zoom. */
class Surface {
  private readonly key = `cg-stand-${++seq}`;
  private tex: Phaser.Textures.CanvasTexture | null = null;
  readonly image: Phaser.GameObjects.Image;
  scale = 0;

  constructor(private scene: Phaser.Scene, readonly rect: Screen, depth: number) {
    this.image = scene.add.image(rect.x, rect.y, "__DEFAULT").setOrigin(0).setDepth(depth);
  }

  ensureScale(scale: number): boolean {
    if (scale === this.scale && this.tex) return false;
    this.scale = scale;
    const t = this.scene.textures;
    if (t.exists(this.key)) t.remove(this.key);
    this.tex = t.createCanvas(this.key, Math.round(this.rect.w * scale), Math.round(this.rect.h * scale));
    this.image.setTexture(this.key).setDisplaySize(this.rect.w, this.rect.h);
    return true;
  }

  paint(draw: (ctx: CanvasRenderingContext2D) => void) {
    if (!this.tex) return;
    const ctx = this.tex.getContext();
    ctx.save();
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, this.rect.w, this.rect.h);
    ctx.fillStyle = SCREEN_BG;
    ctx.fillRect(0, 0, this.rect.w, this.rect.h);
    draw(ctx);
    scanlines(ctx, this.rect);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(this.rect.mask, 0, 0);
    ctx.restore();
    this.tex.refresh();
  }

  destroy() {
    this.image.destroy();
    if (this.scene.textures.exists(this.key)) this.scene.textures.remove(this.key);
  }
}

/**
 * Runs the five screens just above the building, fading with it when the player
 * walks behind. Returns a cleanup for the scene's shutdown.
 */
export function createCoinGeckoStand(scene: Phaser.Scene, found: CoinGeckoScreens | null, building: Phaser.GameObjects.Image): () => void {
  if (!found) return () => {};
  const depth = building.depth + 0.4;
  const ticker = new Surface(scene, found.screens.ticker, depth);
  const hot = new Surface(scene, found.screens.hot, depth);
  const left = new Surface(scene, found.screens.left, depth);
  const mood = new Surface(scene, found.screens.mood, depth);
  const right = new Surface(scene, found.screens.right, depth);
  const all = [ticker, hot, left, mood, right];

  // ── State ─────────────────────────────────────────────────────────────
  let board: CgToken[] = [];
  let trending: CgToken[] = [];
  let moodData: CgMood | null = null;
  const xrays = new Map<string, CgXray>();
  let tickerOffset = 0, hotOffset = 0;
  let tickerW = 0, hotW = 0;
  let page = 0;
  let blink = false;
  let moodLabel = false;

  const area = new Phaser.Geom.Rectangle(found.x, found.y, found.w, found.h);
  const onCamera = () => Phaser.Geom.Rectangle.Overlaps(scene.cameras.main.worldView, area);

  // ── Painters ──────────────────────────────────────────────────────────
  const paintTicker = () => ticker.paint((ctx) => {
    const items = tickerItems(board);
    ctx.font = `7px ${FONT}`;
    ctx.textBaseline = "middle";
    if (!tickerW) tickerW = width(ctx, items);
    scroll(ctx, items, ticker.rect, tickerOffset, tickerW, 1, "READING THE MARKET...");
  });

  const paintHot = () => hot.paint((ctx) => {
    const items = hotItems(trending);
    ctx.font = `6px ${FONT}`;
    ctx.textBaseline = "middle";
    if (!hotW) hotW = width(ctx, items);
    scroll(ctx, items, hot.rect, hotOffset, hotW, -1, "");
  });

  const paintMood = () => mood.paint((ctx) => drawMood(ctx, scene, moodData, blink, moodLabel, mood.rect.w));

  const paintCards = () => {
    const movers = [...board].filter((t) => t.change24h !== null)
      .sort((a, b) => Math.abs(b.change24h!) - Math.abs(a.change24h!)).slice(0, 6);
    const mover = movers.length ? movers[page % movers.length] : null;
    left.paint((ctx) => drawMover(ctx, left.rect, scene, mover, movers.length ? page % movers.length : 0, movers.length));
    const scanned = trending.map((t) => xrays.get(t.mint)).filter((x): x is CgXray => !!x).slice(0, 5);
    const x = scanned.length ? scanned[page % scanned.length] : null;
    right.paint((ctx) => drawXray(ctx, right.rect, scene, x, scanned.length ? page % scanned.length : 0, scanned.length));
  };

  const paintAll = () => { paintTicker(); paintHot(); paintMood(); paintCards(); };

  // ── Scale follows the camera zoom (1 art px = 1 screen px block) ──────
  const syncScale = () => {
    const scale = Phaser.Math.Clamp(Math.round(scene.cameras.main.zoom), 1, 8);
    let changed = false;
    for (const s of all) changed = s.ensureScale(scale) || changed;
    if (changed) { tickerW = 0; hotW = 0; paintAll(); }
  };
  syncScale();

  // The faces and icons, then a repaint with them.
  const missing = Object.entries(ART).filter(([key]) => !scene.textures.exists(key));
  if (missing.length) {
    for (const [key, url] of missing) scene.load.image(key, url);
    scene.load.once(Phaser.Loader.Events.COMPLETE, () => { if (scene.sys.isActive()) paintAll(); });
    scene.load.start();
  }

  // ── Data: only while the stand is on camera ───────────────────────────
  let lastFetch = 0;
  const loadLogos = (tokens: Array<{ mint: string; image: string | null }>) => {
    let pending = 0;
    scene.load.setCORS("anonymous");
    for (const t of tokens) {
      if (!t.image || scene.textures.exists(logoKey(t.mint))) continue;
      scene.load.image(logoKey(t.mint), t.image);
      pending++;
    }
    if (!pending) return;
    scene.load.once(Phaser.Loader.Events.COMPLETE, () => { if (onCamera()) paintCards(); });
    scene.load.start();
  };
  const get = async <T>(view: string): Promise<T | null> => {
    try {
      const r = (await (await fetch(`/api/coingecko/${view}`)).json()) as CgResult<T>;
      return r.ok ? r.data : null;
    } catch { return null; }
  };
  const fetchData = async () => {
    lastFetch = Date.now();
    const [b, h, m] = await Promise.all([get<CgToken[]>("board"), get<CgToken[]>("trending"), get<CgMood>("mood")]);
    if (!scene.sys.isActive()) return;
    board = b ?? board;
    trending = h ?? trending;
    moodData = m ?? moodData;
    tickerW = 0; hotW = 0;
    loadLogos([...board, ...trending]);
    paintAll();
    // The X-ray screen scans what is hot; the server caches each scan city-wide.
    const scans = await Promise.all(trending.slice(0, 5).map((t) => get<CgXray>(`xray?mint=${t.mint}`)));
    if (!scene.sys.isActive()) return;
    for (const x of scans) if (x) xrays.set(x.mint, x);
    loadLogos(scans.filter((x): x is CgXray => !!x));
    paintCards();
  };

  // ── Timers and per-frame work ─────────────────────────────────────────
  const tick = scene.time.addEvent({
    delay: 1000, loop: true,
    callback: () => { if (onCamera() && Date.now() - lastFetch > REFRESH_MS) void fetchData(); },
  });
  const pager = scene.time.addEvent({ delay: PAGE_MS, loop: true, callback: () => { page++; if (onCamera()) paintCards(); } });
  // The mood screen says what it is: the face, then "FEAR & GREED" for a moment.
  const flipMood = () => {
    moodLabel = !moodLabel;
    if (onCamera()) paintMood();
    moodTimer = scene.time.delayedCall(moodLabel ? MOOD_LABEL_MS : MOOD_FACE_MS, flipMood);
  };
  let moodTimer: Phaser.Time.TimerEvent = scene.time.delayedCall(MOOD_FACE_MS, flipMood);
  // The mood face blinks: shut for a beat every few seconds.
  const blinker = scene.time.addEvent({
    delay: 3400, loop: true,
    callback: () => {
      if (!onCamera()) return;
      blink = true; paintMood();
      scene.time.delayedCall(160, () => { blink = false; if (onCamera()) paintMood(); });
    },
  });

  let sinceBand = 0;
  let lastPx = -1;
  // A throw inside a scene "update" listener stops Phaser's frame loop and
  // freezes the whole city, so the stand catches its own, reports it once and
  // stops animating instead.
  let broken = false;
  const onUpdate = (t: number, dt: number) => {
    if (broken) return;
    try { step(t, dt); } catch (e) {
      broken = true;
      console.error("[CoinGeckoStand] screens stopped:", e);
    }
  };
  const step = (_t: number, dt: number) => {
    tickerOffset += (dt / 1000) * TICKER_SPEED;
    hotOffset += (dt / 1000) * HOT_SPEED;
    if (!onCamera()) return;
    syncScale();
    for (const s of all) s.image.setAlpha(building.alpha);
    sinceBand += dt;
    if (sinceBand < 33) return;
    sinceBand = 0;
    // Skip repaints that land on the same texture pixel: identical uploads.
    const px = Math.floor(tickerOffset * ticker.scale) * 100000 + Math.floor(hotOffset * hot.scale);
    if (px === lastPx) return;
    lastPx = px;
    paintTicker();
    paintHot();
  };
  scene.events.on("update", onUpdate);

  return () => {
    scene.events.off("update", onUpdate);
    tick.remove();
    pager.remove();
    blinker.remove();
    moodTimer.remove();
    for (const s of all) s.destroy();
  };
}

// ── Painting ────────────────────────────────────────────────────────────

type Item = { text: string; color: string; gap: number };

function tickerItems(board: CgToken[]): Item[] {
  if (!board.length) return [];
  const out: Item[] = [{ text: "PRICES BY COINGECKO", color: GECKO, gap: 20 }];
  for (const t of board) {
    out.push({ text: t.symbol, color: "#FFFFFF", gap: 5 });
    out.push({ text: `${fmtPrice(t.price)} ${fmtPct(t.change24h)}`, color: moveColor(t.change24h), gap: 18 });
  }
  return out;
}

function hotItems(trending: CgToken[]): Item[] {
  if (!trending.length) return [];
  const out: Item[] = [{ text: "TRENDING ON SOLANA", color: HOT_ORANGE, gap: 16 }];
  trending.forEach((t, i) => {
    out.push({ text: `#${i + 1}`, color: HOT_ORANGE, gap: 4 });
    out.push({ text: t.symbol, color: "#FFFFFF", gap: 4 });
    out.push({ text: fmtPct(t.change24h), color: moveColor(t.change24h), gap: 16 });
  });
  return out;
}

function width(ctx: CanvasRenderingContext2D, items: Item[]): number {
  return items.reduce((w, it) => w + ctx.measureText(it.text).width + it.gap, 0);
}

/** One looping strip: `dir` 1 runs right to left, -1 left to right. */
function scroll(ctx: CanvasRenderingContext2D, items: Item[], r: Rect, offset: number, total: number, dir: 1 | -1, idle: string) {
  if (!total) {
    if (idle) { ctx.fillStyle = FLAT; ctx.fillText(idle, 4, r.h / 2 + 0.5); }
    return;
  }
  const cycle = total + r.w;
  const shift = offset % cycle;
  let x = dir === 1 ? r.w - shift : shift - total;
  const y = r.h / 2 + 0.5;
  for (const it of items) {
    const w = ctx.measureText(it.text).width;
    if (x + w > 0 && x < r.w) { ctx.fillStyle = it.color; ctx.fillText(it.text, x, y); }
    x += w + it.gap;
  }
}

/** Draws one of ART into the box; false when it has not loaded. */
function art(ctx: CanvasRenderingContext2D, scene: Phaser.Scene, key: string, x: number, y: number, size: number): boolean {
  if (!scene.textures.exists(key)) return false;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(scene.textures.get(key).getSourceImage() as CanvasImageSource, x, y, size, size);
  ctx.restore();
  return true;
}

/** The mood face, blinking, and the score with a five-step lamp row. */
function drawMood(ctx: CanvasRenderingContext2D, scene: Phaser.Scene, mood: CgMood | null, blink: boolean, label: boolean, w: number) {
  if (!mood) return;
  const color = moodColor(mood.value);
  if (label) {
    // What this screen is, then the mood in one word.
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `5px ${FONT}`;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText("FEAR &", w / 2, 7, w - 4);
    ctx.fillText("GREED", w / 2, 14, w - 4);
    ctx.font = `6px ${FONT}`;
    ctx.fillStyle = color;
    ctx.fillText(MOOD_WORD[moodOf(mood.sentiment, mood.value)], w / 2, 23, w - 4);
    return;
  }
  const key = `cg-mood-${moodOf(mood.sentiment, mood.value)}`;
  if (scene.textures.exists(key)) {
    // The 36px face at three quarters, in its own pixels so the lids line up.
    ctx.save();
    ctx.translate(1, 1);
    ctx.scale(0.75, 0.75);
    ctx.drawImage(scene.textures.get(key).getSourceImage() as CanvasImageSource, 0, 0);
    if (blink) {
      for (const x of [9, 22]) {
        ctx.fillStyle = "#4ccc00";
        ctx.fillRect(x, 16, 5, 5);
        ctx.fillStyle = "#000000";
        ctx.fillRect(x, 19, 5, 1);
      }
    }
    ctx.restore();
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `8px ${FONT}`;
  ctx.fillStyle = color;
  ctx.fillText(String(mood.value), 38, 11);
  const steps = ["#ff4d4d", "#ff8c42", "#ffd166", "#b7e928", "#14f195"];
  const lit = Math.min(4, Math.floor(mood.value / 20));
  steps.forEach((c, i) => {
    ctx.fillStyle = i === lit ? c : mix(SCREEN_BG, c, 0.3);
    ctx.fillRect(29 + i * 4, 20, 3, 5);
  });
}

/** A screen title: a coloured bar with the name in it. */
function header(ctx: CanvasRenderingContext2D, r: Rect, text: string, color: string) {
  ctx.fillStyle = mix(SCREEN_BG, color, 0.35);
  ctx.fillRect(0, 0, r.w, 9);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `5px ${FONT}`;
  ctx.fillStyle = color;
  ctx.fillText(text, r.w / 2, 5);
}

/** Page dots along the bottom. */
function dots(ctx: CanvasRenderingContext2D, r: Rect, i: number, n: number) {
  if (n < 2) return;
  const total = n * 3 - 1;
  const x0 = Math.round((r.w - total) / 2);
  for (let k = 0; k < n; k++) {
    ctx.fillStyle = k === i ? "#FFFFFF" : "#2c3b33";
    ctx.fillRect(x0 + k * 3, r.h - 4, 2, 2);
  }
}

function logo(ctx: CanvasRenderingContext2D, scene: Phaser.Scene, mint: string, cx: number, cy: number, size: number, ring: string) {
  const key = logoKey(mint);
  const tex = scene.textures.exists(key) ? scene.textures.get(key) : null;
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(cx, cy, size / 2 + 1, 0, Math.PI * 2);
  ctx.fill();
  if (!tex) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(tex.getSourceImage() as CanvasImageSource, cx - size / 2, cy - size / 2, size, size);
  ctx.restore();
}

/** MOVERS: one token per page, tinted by its move, with a bar for how hard it moved. */
function drawMover(ctx: CanvasRenderingContext2D, r: Rect, scene: Phaser.Scene, t: CgToken | null, i: number, n: number) {
  header(ctx, r, "MOVERS", GECKO);
  if (!t) return;
  const ch = t.change24h ?? 0;
  const color = moveColor(t.change24h);
  const k = Math.min(Math.abs(ch) / 8, 1);
  ctx.fillStyle = ch >= 0 ? mix(SCREEN_BG, "#0f6b4c", k) : mix(SCREEN_BG, "#6b1f33", k);
  ctx.fillRect(2, 11, r.w - 4, r.h - 17);
  logo(ctx, scene, t.mint, r.w / 2, 24, 18, "#FFFFFF");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `6px ${FONT}`;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(t.symbol.slice(0, 6), r.w / 2, 40, r.w - 6);
  ctx.font = `5px ${FONT}`;
  ctx.fillStyle = "#C4C4D8";
  ctx.fillText(fmtPrice(t.price), r.w / 2, 48, r.w - 6);
  // The move, with a pixel arrow.
  ctx.font = `6px ${FONT}`;
  ctx.fillStyle = color;
  ctx.fillText(fmtPct(t.change24h).replace("+", ""), r.w / 2 + 3, 57, r.w - 12);
  const ax = Math.round(r.w / 2 - ctx.measureText(fmtPct(t.change24h)).width / 2 - 2);
  art(ctx, scene, ch >= 0 ? "cg-arrow-up" : "cg-arrow-down", ax - 7, 52, 10);
  dots(ctx, r, i, n);
}

/** X-RAY: a hot token's logo, name, traffic light and verdict, down a narrow oval. */
function drawXray(ctx: CanvasRenderingContext2D, r: Rect, scene: Phaser.Scene, x: CgXray | null, i: number, n: number) {
  const mid = r.w / 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `5px ${FONT}`;
  ctx.fillStyle = "#7FD3FF";
  ctx.fillText("X-RAY", mid, 10, r.w - 2);
  if (!x) {
    ctx.fillStyle = FLAT;
    ctx.fillText("SCAN", mid, r.h / 2, r.w - 4);
    return;
  }
  const color = LEVEL[x.verdict];
  logo(ctx, scene, x.mint, mid, 18, 10, color);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(x.symbol.slice(0, 5), mid, 28, r.w - 2);
  art(ctx, scene, `cg-traffic-${x.verdict === "unknown" ? "off" : x.verdict}`, Math.round(mid) - 12, 28, 24);
  ctx.fillStyle = color;
  ctx.fillText(VERDICT[x.verdict], mid, 56, r.w - 2);
  dots(ctx, { ...r, h: r.h - 2 }, i, n);
}

/** Faint CRT lines over every screen. */
function scanlines(ctx: CanvasRenderingContext2D, r: Rect) {
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  for (let y = 1; y < r.h; y += 2) ctx.fillRect(0, y, r.w, 1);
}

const logoKey = (mint: string) => `cg-logo-${mint}`;
const moveColor = (n: number | null) => (n === null ? FLAT : n > 0 ? UP : n < 0 ? DOWN : FLAT);

function fmtPct(n: number | null): string {
  return n === null ? "" : `${n > 0 ? "+" : ""}${n.toFixed(1)}%`;
}

function fmtPrice(n: number | null): string {
  if (n === null) return "";
  if (n >= 1000) return `$${n.toFixed(0)}`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  if (n >= 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toPrecision(3)}`;
}

function mix(a: string, b: string, k: number): string {
  const ch = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const ca = ch(a), cb = ch(b);
  return `rgb(${ca.map((v, i) => Math.round(v + (cb[i] - v) * k)).join(",")})`;
}
