"use client";

import { useEffect, useMemo, useState } from "react";
import type { Measure } from "@/lib/broadcast/layout";

/** Widths are taken at this size and scaled: Geist's letters are the same shape at every size. */
const AT = 100;
/** Hours of new warnings mustn't add up. */
const KEEP = 3000;

function measurer(family: string): Measure {
  const ctx = document.createElement("canvas").getContext("2d");
  const seen = new Map<string, number>();
  return (text, size, weight) => {
    if (!ctx) return text.length * size * 0.56;
    const key = `${weight}|${text}`;
    let w = seen.get(key);
    if (w == null) {
      if (seen.size >= KEEP) seen.clear();
      ctx.font = `${weight} ${AT}px ${family}`;
      seen.set(key, (w = ctx.measureText(text).width));
    }
    return (w * size) / AT;
  };
}

/** The widths of words in the app's own letters, for the layout; measured again once those letters have loaded. */
export function useAirMeasure(): { measure: Measure; family: string } {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    const { fontFamily } = getComputedStyle(document.body);
    void Promise.resolve(document.fonts?.load(`700 40px ${fontFamily}`))
      .catch(() => {})
      .then(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, []);
  return useMemo(() => {
    const family = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    return { measure: measurer(family), family, loaded };
  }, [loaded]);
}
