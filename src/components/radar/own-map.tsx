"use client";

import { useCallback, useRef } from "react";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import type { BufferStatus } from "@/lib/radar/layer-manager";
import { ageOf, agesOf } from "@/lib/radar/joined-view";
import { useOwnMap, type OwnMap, type OwnMapState } from "@/store/own-map-store";
import { Toggle } from "../ui/misc";

/** Why it doesn't look like NOAA's map. */
export const OWN_MAP_WHY = "It can look stronger than NOAA's map: it shows the lowest beam of one radar, where NOAA's mixes several radars and heights.";

const NOAA_INSTEAD: Partial<Record<OwnMapState, string>> = {
  loading: "Loading our own radar map",
  far: "NOAA's map. Zoom in for our own, with more detail.",
  outside: "NOAA's map. Our own doesn't reach here.",
  west: "NOAA's map. Our own stops at the Rocky Mountains for now.",
  old: "NOAA's map. Our own has no new scans right now.",
  past: "NOAA's map. Our own doesn't go back this far.",
  saving: "NOAA's map. To save data, only the newest picture is our own.",
  slow: "NOAA's map. On a slow connection, only the newest picture is our own.",
  partly: "NOAA's map, partly our own (Experiment).",
  little: "NOAA's map. Our own can't see well here.",
  missing: "NOAA's map. This server doesn't have our own.",
  unable: "NOAA's map. This device can't draw our own.",
};

/**
 * Whose map it is and how old its scans are, while it's ours; null while it's NOAA's. Short: it has one line in the
 * legend. `now` is the device's time, `clock` what's known to be wrong with it.
 */
export function ownMapCaption({ state, times, clock }: Pick<OwnMap, "state" | "times" | "clock">, now: number, t: Translator): string | null {
  if (state !== "shown" || !times.length) return null;
  const age = agesOf(times, now + clock);
  if (!age) return t("Our map (Experiment)");
  return age.from === age.to ? t("Our map (Experiment), {n} min old", { n: age.to }) : t("Our map (Experiment), {from} to {to} min old", { from: age.from, to: age.to });
}

/**
 * At the foot of the map while our own radar map is switched on: the value under the pointer or where the map was
 * tapped and whose it is, else why NOAA's map is on screen, else (`caption`, where no legend says it) that it's ours.
 */
export function OwnMapLine({ now, caption }: { now: number; caption: boolean }) {
  const t = useT();
  const own = useOwnMap();
  const { state, reading } = own;
  if (reading) {
    const n = reading === "noaa" ? null : ageOf(reading.time, now + own.clock);
    const scanned = reading === "noaa" ? "" : n === null ? reading.radar : t("{radar} scanned {n} min ago", { radar: reading.radar, n });
    return (
      <p className="overlay px-2.5 py-1 text-xs text-ink-2 tabular">
        {reading === "noaa" ? (
          t("NOAA's map here. Our own can't tell at this place.")
        ) : (
          <>
            <b className="font-semibold text-ink">{reading.dbz === null ? t("Nothing here") : `${Math.round(reading.dbz)} dBZ`}</b>. {scanned}
          </>
        )}
      </p>
    );
  }
  const instead = NOAA_INSTEAD[state];
  const text = instead ? t(instead) : caption ? ownMapCaption(own, now, t) : null;
  return text ? (
    // The ages change with every frame: nothing to say out loud.
    <p role={instead && "status"} className="overlay px-2.5 py-1 text-xs text-ink-2 tabular">
      {text}
    </p>
  ) : null;
}

/** Its switch in the radar's settings. */
export function OwnMapToggle({ checked, onChange, waiting }: { checked: boolean; onChange: (on: boolean) => void; waiting?: string | false }) {
  const t = useT();
  const missing = useOwnMap((s) => s.state === "missing");
  return (
    <div>
      <Toggle label={t("Our own radar map (Experiment)")} waiting={waiting || (missing && t("This server doesn't have it."))} checked={checked} onChange={onChange} />
      <p className="label">
        {t("Every radar's own scan, joined on your device: sharper once you zoom in. Where it can't see well, NOAA's map shows.")} {t(OWN_MAP_WHY)}
      </p>
    </div>
  );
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
