/**
 * Whether the picture is happening now, for a viewer who just tuned in. LIVE
 * only stands over the newest radar while its loop runs; an old storm says
 * REPLAY with its date, whatever else is switched off.
 */

/** A newest scan older than this isn't "live" any more: the radar or the connection is down. */
export const FRESH_MIN = 20;

export type AirSign = "live" | "replay" | "paused" | "held" | null;

export interface SignInput {
  /** The archive's moment is on air, or a clip is being made of the loop. */
  replay: boolean;
  /** "Hold the picture": viewers keep seeing the last one. */
  held: boolean;
  playing: boolean;
  /** The loop is still getting its scans. */
  loading: boolean;
  /** Epoch ms of the newest scan the radar really made; null before there is one. */
  newest: number | null;
  now: number;
  /** The LIVE sign is switched on. */
  live: boolean;
}

/** What the sign says. REPLAY, PAUSED and "picture held" can't be switched off. */
export function airSign(i: SignInput): AirSign {
  // Before "held": an old storm keeps its date also on a picture that is held.
  if (i.replay) return "replay";
  if (i.held) return "held";
  if (!i.playing && !i.loading) return "paused";
  return i.live && i.newest != null && i.now - i.newest <= FRESH_MIN * 60_000 ? "live" : null;
}

export type AgeUnit = "now" | "min" | "hours" | "days" | "ahead";

/** How long ago a radar picture was made, in the largest unit that says it well. */
export function radarAge(time: number, now: number): { unit: AgeUnit; n: number } {
  const min = Math.round((now - time) / 60_000);
  if (min < -1) return { unit: "ahead", n: -min };
  if (min <= 0) return { unit: "now", n: 0 };
  if (min < 90) return { unit: "min", n: min };
  const h = Math.round(min / 60);
  return h < 48 ? { unit: "hours", n: h } : { unit: "days", n: Math.round(h / 24) };
}
