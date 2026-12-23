import type { AirInput } from "./model";

/**
 * "Hold the picture": viewers keep all of one moment, its words, its map and
 * its sign, whatever goes on underneath. An old storm stays a REPLAY with its
 * date, also when the controls are back at the radar of now by then; a picture
 * of now never turns into a replay.
 */
export function keepPicture(
  /** What was kept so far. */
  kept: AirInput | null,
  {
    held,
    ready,
    said,
  }: {
    held: boolean;
    /** The map, the radar and the warnings were there once: a window that has only just opened has nothing worth keeping yet. */
    ready: boolean;
    /** What the picture would say if it went on. */
    said: AirInput;
  },
): AirInput | null {
  if (!held) return null;
  if (kept || !ready) return kept;
  return { ...said, sign: said.sign === "replay" ? "replay" : "held" };
}

/**
 * Where an old storm stands, for the controls: `on` air, still on the picture
 * that's `held` though they are back at the radar of now, or `next` as soon as
 * a held picture of now is let go.
 */
export function heldOldStorm({ held, heldReplay, archived }: { held: boolean; /** The held picture shows one. */ heldReplay: boolean; /** The archive is what goes on underneath. */ archived: boolean }): "on" | "held" | "next" | null {
  if (held && !heldReplay) return archived ? "next" : null;
  return archived ? "on" : held ? "held" : null;
}
