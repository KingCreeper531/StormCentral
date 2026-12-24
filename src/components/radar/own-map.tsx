"use client";

import { useCallback, useRef } from "react";
import type { Translator } from "@/lib/i18n/core";
import type { BufferStatus } from "@/lib/radar/layer-manager";
import { agesOf } from "@/lib/radar/joined-basics";
import type { OwnMap } from "@/store/own-map-store";

/**
 * Whose map it is and how old its scans are, while it's ours; null while it's NOAA's. Short: it has one line in the
 * legend. `now` is the device's time, `clock` what's known to be wrong with it.
 */
export function ownMapCaption({ state, times, moved, clock }: Pick<OwnMap, "state" | "times" | "moved" | "clock">, now: number, t: Translator): string | null {
  if (state !== "shown" || !times.length) return null;
  const age = agesOf(times, now + clock);
  if (!age) return t("Our map (Experiment)");
  if (moved) {
    return age.from === age.to
      ? t("Our map (Experiment), moved to now. Scans {n} min old", { n: age.to })
      : t("Our map (Experiment), moved to now. Scans {from} to {to} min old", { from: age.from, to: age.to });
  }
  return age.from === age.to ? t("Our map (Experiment), {n} min old", { n: age.to }) : t("Our map (Experiment), {from} to {to} min old", { from: age.from, to: age.to });
}

/**
 * A frame of the loop is ready when NOAA's pictures for it are in and, while our own map is up, our scans as well
 * (`scans`, per frame). The two follow the same list of frames a moment apart: only together do they say anything.
 */
export function joinedStatus(pictures: BufferStatus, scans: readonly boolean[] | null): BufferStatus {
  if (scans?.length !== pictures.ready.length) return pictures;
  const ready = pictures.ready.map((r, i) => r && scans[i]!);
  return { ...pictures, ready, loaded: ready.filter(Boolean).length };
}

/** Joins what the two layers report into the one status the loop waits for. */
export function useJoinedStatus(onStatus: (s: BufferStatus) => void) {
  const pictures = useRef<BufferStatus | null>(null);
  const scans = useRef<readonly boolean[] | null>(null);
  const tell = useCallback(() => {
    if (pictures.current) onStatus(joinedStatus(pictures.current, scans.current));
  }, [onStatus]);
  const onPictures = useCallback(
    (s: BufferStatus) => {
      pictures.current = s;
      tell();
    },
    [tell],
  );
  const onScans = useCallback(
    (r: readonly boolean[] | null) => {
      scans.current = r;
      tell();
    },
    [tell],
  );
  return { onPictures, onScans };
}
