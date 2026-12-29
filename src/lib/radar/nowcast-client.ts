/** The way to the future radar's worker. What runs it (nowcast-run.ts) comes with the first job: its answers take a while anyway, and the page starts without it. */
import type { NowcastResponse } from "./nowcast-view";
import type { Reading } from "./reading";

type Run = typeof import("./nowcast-run");
const code = (): Promise<Run> => import("./nowcast-run");

/** Set when the worker can't start here: no more attempts this session. */
let broken = false;
export const nowcastBroke = () => void (broken = true);
/** Workers that can draw (OffscreenCanvas) are needed; without them there's no future radar. */
export const nowcastSupported = () => !broken && typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined";

/** Starts a job, superseding any other; `cancel` stops it. */
export function runNowcast(...job: Parameters<Run["runNowcast"]>): { promise: Promise<NowcastResponse>; cancel: () => void } {
  let cancel: (() => void) | null = null;
  let over = false;
  return {
    promise: code().then(
      (m) => {
        if (over) return { id: 0, ok: false };
        const run = m.runNowcast(...job);
        ({ cancel } = run);
        return run.promise;
      },
      // Tried again later, as when the pictures don't come.
      () => ({ id: 0, ok: false, gap: "failed" }),
    ),
    cancel: () => {
      over = true;
      cancel?.();
    },
  };
}

/** What the picture shows around a place; null when it couldn't be read. */
export const runReading = (...job: Parameters<Run["runReading"]>): Promise<Reading | null> => code().then((m) => m.runReading(...job), () => null);
