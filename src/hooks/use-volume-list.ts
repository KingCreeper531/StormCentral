"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { listLevel2, liveVolumes } from "@/lib/pro/nexrad/aws";

/** One Level II volume: its file, or the chunks so far of one that the archive doesn't have yet. */
export interface ListedVolume {
  time: number;
  files: { url: string } | { urls: string[] };
}

type Asked = { isError: boolean; isPaused: boolean };
const fails = (q: Asked) => q.isError || q.isPaused;
/** No new scans can come right now: neither list answers. `live` is null in the past, where there are none to wait for. */
export const noNewScans = (archive: Asked, live: Asked | null) => !!live && fails(archive) && fails(live);

/**
 * A radar's newest Level II volumes, oldest first: enough for a loop of
 * `count` and a few before it. `until`: up to this past time instead of now.
 */
export function useVolumeList(site: string, count: number, until: number | null) {
  const spanMin = count * 7 + 30;
  const list = useQuery({
    queryKey: ["pro-l2", site, spanMin, until],
    queryFn: ({ signal }) => listLevel2(site, (until ?? Date.now()) - spanMin * 60_000, signal, until ?? undefined),
    refetchInterval: until != null ? false : 90_000,
    staleTime: until != null ? Infinity : 45_000,
    retry: 1,
  });
  // Live, the volumes the archive bucket doesn't have yet (it publishes each about 11 minutes after
  // the scan starts) come from the real-time chunks, the newest one as it's being scanned.
  const chunked = useQuery({
    queryKey: ["pro-l2-live", site],
    queryFn: ({ signal }) => liveVolumes(site, 3, signal),
    enabled: until == null,
    refetchInterval: 15_000,
    staleTime: 10_000,
    retry: 1,
  });
  const volumes = useMemo(() => {
    const files = list.data ?? [];
    const lastFile = files.at(-1)?.time ?? 0;
    const live = (until == null ? (chunked.data ?? []) : []).filter((v) => v.time > lastFile + 30_000);
    return [...files.map((f): ListedVolume => ({ time: f.time, files: { url: f.url } })), ...live.map((v): ListedVolume => ({ time: v.time, files: { urls: v.urls } }))];
  }, [list.data, chunked.data, until]);
  return { volumes, isLoading: list.isLoading, isError: list.isError, isSuccess: list.isSuccess, stopped: noNewScans(list, until == null ? chunked : null) };
}
