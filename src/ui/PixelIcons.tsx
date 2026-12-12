"use client";

import { useButtonFeel, feelStyle } from "@/ui/useButtonFeel";

/** The few shared pixel pieces of Sol City's UI that this stand's window uses. */

const FONT = '"Press Start 2P", monospace';

/** The × that closes a window: a white icon tinted through a CSS mask. */
function CloseButton({ onClick, color }: { onClick: () => void; color: string }) {
  const feel = useButtonFeel();
  return (
    <button
      onClick={onClick} aria-label="Close" {...feel.handlers}
      style={{ background: "none", border: "none", padding: 0, cursor: "pointer", lineHeight: 0, flexShrink: 0, ...feelStyle(feel, { pressScale: 0.85 }) }}
    >
      <span aria-hidden style={{
        display: "block", width: 22, height: 22, background: color,
        maskImage: "url(/assets/ui/icon_close.png)", maskMode: "luminance", maskSize: "100% 100%", maskRepeat: "no-repeat",
      }} />
    </button>
  );
}

/** A window's header row: logo and title on the left, close on the right. */
export function PanelTitleBar({ title, onClose, color, logo, style }: {
  title: string;
  onClose: () => void;
  color: string;
  logo?: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 14, ...style }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
        {logo}
        <span style={{ fontFamily: FONT, fontSize: 12, color, letterSpacing: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {title}
        </span>
      </div>
      <CloseButton onClick={onClose} color={color} />
    </div>
  );
}

export function PixelImg({ src, size, style, alt = "" }: { src: string; size: number; style?: React.CSSProperties; alt?: string }) {
  return (
    <img
      src={src} alt={alt} draggable={false}
      style={{ height: size, width: "auto", display: "inline-block", verticalAlign: "middle", imageRendering: "pixelated", flexShrink: 0, ...style }}
    />
  );
}

/** Draw a bitmap of rows ("#" = filled) as crisp squares. */
export function Bitmap({ rows, size, color }: { rows: string[]; size: number; color: string }) {
  const h = rows.length;
  const w = rows[0].length;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${w} ${h}`} shapeRendering="crispEdges" style={{ display: "inline-block", verticalAlign: "middle", flexShrink: 0 }}>
      {rows.flatMap((r, y) => [...r].map((c, x) => (c === "#" ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={color} /> : null)))}
    </svg>
  );
}

/** Rank in a list: gold, silver and bronze medals, then a plain number. */
export function RankBadge({ rank, size = 18 }: { rank: number; size?: number }) {
  const colors = ["#FFD700", "#C0C7D1", "#CD7F32"];
  if (rank > 3) return <span style={{ display: "inline-block", minWidth: size, textAlign: "center", color: "#8888aa" }}>{rank}</span>;
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", justifyContent: "center", width: size, height: size,
      background: colors[rank - 1], color: "#1a1405", fontSize: Math.round(size * 0.45), fontFamily: FONT, flexShrink: 0,
      clipPath: "polygon(25% 0, 75% 0, 100% 25%, 100% 75%, 75% 100%, 25% 100%, 0 75%, 0 25%)",
    }}>
      {rank}
    </span>
  );
}
