"use client";

import { useState, type CSSProperties } from "react";

export interface ButtonFeel {
  hover: boolean;
  pressed: boolean;
  handlers: {
    onMouseEnter: () => void;
    onMouseLeave: () => void;
    /** Pass the event so a finger press can answer with a tick; a mouse press never buzzes. */
    onPointerDown: (e?: { pointerType?: string }) => void;
    onPointerUp: () => void;
  };
}

/**
 * Hover + press tracking shared by every clickable control in the HUD, so
 * each button only has to say how hover/press should look, not how to
 * detect them. Leaving on mid-press (dragging off a held button) clears the
 * press too — nothing should stay "stuck down" once the pointer is gone.
 *
 * A finger press answers with the lightest tick (a short vibration), so every
 * HUD button feels pressed on the Seeker and Android browsers.
 */
export function useButtonFeel(): ButtonFeel {
  const [hover, setHover] = useState(false);
  const [pressed, setPressed] = useState(false);
  return {
    hover,
    pressed,
    handlers: {
      onMouseEnter: () => setHover(true),
      onMouseLeave: () => { setHover(false); setPressed(false); },
      onPointerDown: (e) => {
        setPressed(true);
        if (e?.pointerType === "touch") navigator.vibrate?.(8);
      },
      onPointerUp: () => setPressed(false),
    },
  };
}

/**
 * Hover/press as a plain filter + scale, layered on top of whatever a
 * button's own style already is — every color in this HUD is a different
 * literal (hex, rgba, a CSS var), so nudging brightness is the one dial that
 * works the same on all of them instead of each button hand-tuning its own
 * hover/press alphas.
 */
export function feelStyle(
  feel: Pick<ButtonFeel, "hover" | "pressed">,
  opts?: { hoverBrightness?: number; pressBrightness?: number; pressScale?: number },
): CSSProperties {
  const { hoverBrightness = 1.15, pressBrightness = 0.92, pressScale = 0.96 } = opts ?? {};
  return {
    filter: feel.pressed ? `brightness(${pressBrightness})` : feel.hover ? `brightness(${hoverBrightness})` : "none",
    transform: feel.pressed ? `scale(${pressScale})` : "none",
    transition: "filter 0.12s, transform 0.08s",
  };
}
