"use client";

import { useState } from "react";
import CoinGeckoPanel from "@/ui/CoinGeckoPanel";
import GekkoDialog from "@/ui/GekkoDialog";
import StandCanvas from "@/game/StandCanvas";

export default function Page() {
  const [open, setOpen] = useState(false);
  return (
    <main>
      <StandCanvas onTalk={() => setOpen(true)} />
      {!open && <GekkoDialog onOpen={() => setOpen(true)} />}
      {open && (
        <div style={{ position: "fixed", inset: 0, zIndex: 10, display: "flex", alignItems: "center", justifyContent: "center", padding: 6 }}>
          <div onClick={() => setOpen(false)} style={{ position: "absolute", inset: 0, background: "rgba(6,10,20,0.6)" }} />
          <div role="dialog" aria-label="CoinGecko" style={{
            position: "relative", width: "100%", maxWidth: 880, maxHeight: "100%", overflowY: "auto",
            padding: "clamp(4px, 2vw, 24px)", background: "rgba(10,10,30,0.97)",
            borderWidth: 16, borderStyle: "solid", borderColor: "transparent",
            borderImage: "url(/assets/ui/frame-panel.png) 64 fill / 16px / 0 round", imageRendering: "pixelated",
          }}>
            <CoinGeckoPanel onClose={() => setOpen(false)} />
          </div>
        </div>
      )}
    </main>
  );
}
