"use client";

import { sleptSince } from "@/lib/device-clock";
import { trueTime } from "@/lib/feeds/true-time";
import { isOldList } from "@/lib/opening";
import { knownAt } from "@/lib/warnings-age";
import { useLasting } from "./use-lasting";

/** After sleep a new answer usually takes less. */
const ANSWER_MS = 1_000;

/**
 * Whether a list of warnings that's here is too old to say that there are none now: the one rule for every place that
 * says so, Daily's and Radar's main line, Radar's lists, the picture on air and Pro. By its own age at once
 * (`isOldList`). One from before a shorter sleep only when the new answer takes longer than a moment: the words would
 * only flash, and the sky's colour with them.
 */
export function useListOld(list: { data?: { old?: number }; dataUpdatedAt: number }, now: number): boolean {
  const slept = useLasting(sleptSince(list.dataUpdatedAt), ANSWER_MS);
  return !!list.data && (slept || isOldList(trueTime(knownAt(list)), now));
}
