"use client";

import { preloadPart, usePart } from "@/hooks/use-part";
import type { Forecast } from "@/lib/api/open-meteo";
import { useT } from "@/lib/i18n/use-t";
import { PartFailed } from "../ui/part-failed";

const load = () => import("./forecast-detail").then((m) => m.default);
/** The words come with the first touch, or when a mouse or the keyboard gets there: before the tap is over. */
const get = () => void preloadPart(load);
export const warm = { onPointerEnter: get, onFocus: get };

/** What an hour or a day looks like as a button; its focus ring inside, or the strip would cut it off. */
export const TAP = "rounded-[var(--radius-control)] [--focus-offset:-2px] aria-expanded:bg-ink/7 forced-colors:aria-expanded:border pointer-fine:hover:bg-ink/4";

/** What's open, by its time. `tap` tells one tap from the next: the page scrolls to the words for a tap only. */
export interface Tapped {
  time: number;
  tap: number;
}
export const tapped = (time: number): Tapped => ({ time, tap: performance.now() });

export interface DetailProps {
  f: Forecast;
  now: number;
  of: "hour" | "day";
  i: number;
  /** Where a screen reader hears it, a place that was there before. */
  live: HTMLElement | null;
  tap: number;
  /** A warning leads the page. */
  stern?: boolean;
  /** Nothing about how hard it rains or snows. */
  warned?: boolean;
}

/** The tapped hour or day in words. Where that moves the page, the place around it keeps its height while the code loads. */
export function DetailSlot(props: DetailProps) {
  const t = useT();
  const { Part, failed, gone, retry } = usePart(load);
  return <div className="flex scroll-mb-[calc(var(--tabbar-h)+0.25rem)] flex-col gap-0.5 py-2.5">{Part ? <Part {...props} /> : failed && <PartFailed text={t("This couldn't be loaded. Check your connection.")} gone={gone} onRetry={retry} />}</div>;
}
