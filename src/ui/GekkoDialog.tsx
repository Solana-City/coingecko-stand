"use client";

import { chamferBox } from "@/ui/chamfer";
import { useButtonFeel, feelStyle } from "@/ui/useButtonFeel";

const GECKO = "#8DC63F";

/** Gekko's line at the bottom of the plaza, with the button that opens the stand. */
export default function GekkoDialog({ onOpen }: { onOpen: () => void }) {
  const feel = useButtonFeel();
  return (
    <div style={{ position: "fixed", left: 12, right: 12, bottom: 16, zIndex: 5, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
      <div style={chamferBox(8, {
        display: "flex", flexWrap: "wrap", alignItems: "center", gap: 14, maxWidth: 640, padding: "14px 18px",
        background: "#0f0f26", border: `2px solid ${GECKO}`, pointerEvents: "auto",
      })}>
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
          <div style={{ fontSize: 9, color: GECKO, marginBottom: 8 }}>GEKKO</div>
          <div style={{ fontSize: 8, lineHeight: 1.8, color: "#E6E6F0" }}>
            Hi! I read the market for you, with data from CoinGecko.
          </div>
        </div>
        <button onClick={onOpen} {...feel.handlers} style={{
          ...chamferBox(6, { padding: "12px 16px", background: GECKO, border: "1px solid #5d8a22", color: "#0a0a1e" }),
          fontSize: 8, cursor: "pointer", ...feelStyle(feel),
        }}>
          READ THE MARKET
        </button>
      </div>
    </div>
  );
}
