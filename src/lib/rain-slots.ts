import type { Forecast } from "./api/open-meteo";
import { SLOT_MS } from "./weather/rain-outlook";

/** Three hours. */
const SLOTS = 12;

/** The 15-minute figures from now on: when each one starts, and how much falls in it. Each value is for the 15 minutes before its time. */
export function rainSlots(f: Forecast, now: number): { from: number; mm: number | null }[] {
  const m = f.minutely15;
  const start = m ? m.time.findIndex((s) => s * 1000 > now) : -1;
  if (!m || start < 0) return [];
  return m.time.slice(start, start + SLOTS).map((s, i) => ({ from: s * 1000 - SLOT_MS, mm: m.precip[start + i] ?? null }));
}
