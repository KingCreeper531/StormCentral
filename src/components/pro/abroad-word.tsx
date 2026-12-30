"use client";

import { useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n/use-t";
import { frameAt, syncTime, useProSync } from "@/lib/pro/sync";
import type { RadarFrame } from "@/lib/radar/frames";
import type { BufferStatus } from "@/lib/radar/layer-manager";
import { isOwnPicture } from "@/lib/radar/own/tiles";
import { cn } from "@/lib/utils";
import { usePro } from "./pro-context";

const LINE = "pointer-events-none absolute inset-x-0 bottom-3 z-[5] text-center text-[11px]";

/** What became of the picture another country's panel should be showing: an empty one mustn't pass for dry. And what the stripes of our own ones mean. */
export function AbroadWord({ frames, status }: { frames: readonly RadarFrame[]; status: BufferStatus | null }) {
  const t = useT();
  const { sync } = usePro();
  const index = () => frameAt(frames.map((f) => f.time), syncTime(sync.getState()));
  /** Whether the middle of the map is past where this radar's pictures end. */
  const past = () => {
    const [w, s, e, n] = frames[index()]?.bounds ?? [-180, -90, 180, 90];
    const { lng, lat } = sync.getState().camera;
    return lng < w || lng > e || lat < s || lat > n;
  };
  const i = useSyncExternalStore(sync.subscribe, index, () => -1);
  const beyond = useSyncExternalStore(sync.subscribe, past, () => false);
  const frame = frames[i];
  if (!frame) return null;
  const failed = status?.bare?.has(frame.id) || status?.failed[i] || status?.holed[i] || (isOwnPicture(frame.tileUrl) && status?.ready[i] && !status.pictured[i]);
  const text = beyond ? t("This radar doesn't reach here.") : failed ? t("The radar picture couldn't be loaded.") : !status?.ready[i] ? t("Loading radar") : isOwnPicture(frame.tileUrl) ? t("Striped: no radar sees it.") : null;
  return text && <p className={cn(LINE, failed || beyond ? "text-caution" : "text-ink-2")}>{text}</p>;
}

/** The same for a panel with our own country's radar: only what's missing. `bare`: see BufferStatus. */
export function LostWord({ frames, bare }: { frames: readonly RadarFrame[]; bare: BufferStatus["bare"] }) {
  const t = useT();
  const { sync } = usePro();
  const i = useProSync(sync, (s) => frameAt(frames.map((f) => f.time), syncTime(s)));
  const some = bare?.get(frames[i]?.id ?? "");
  return some !== undefined && <p role="status" className={cn(LINE, "text-caution")}>{t(some ? "Part of the radar picture didn't load." : "The radar picture couldn't be loaded.")}</p>;
}
