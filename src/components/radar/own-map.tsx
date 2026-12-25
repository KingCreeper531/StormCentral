"use client";

import { useCallback, useRef } from "react";
import type { BufferStatus } from "@/lib/radar/layer-manager";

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
