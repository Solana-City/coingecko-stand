"use client";

import { useEffect, useRef } from "react";

/** Mounts the Phaser plaza. Phaser needs `window`, so it loads in the browser only. */
export default function StandCanvas({ onTalk }: { onTalk: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const talk = useRef(onTalk);
  talk.current = onTalk;

  useEffect(() => {
    let game: import("phaser").Game | null = null;
    let gone = false;
    void (async () => {
      // The screens draw text on canvases, which do not wait for a web font.
      const [Phaser, { StandScene }] = await Promise.all([
        import("phaser"), import("./StandScene"), document.fonts.load('8px "Press Start 2P"').catch(() => []),
      ]);
      if (gone || !host.current) return;
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: host.current,
        backgroundColor: "#5f6b76",
        pixelArt: true,
        banner: false,
        audio: { noAudio: true },
        scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
        scene: new StandScene(() => talk.current()),
      });
    })();
    return () => { gone = true; game?.destroy(true); };
  }, []);

  return <div ref={host} style={{ position: "fixed", inset: 0 }} />;
}
