"use client";

import { useState } from "react";
import { successor } from "@/lib/auto-outlook/successor";
import type { AutoArea } from "@/lib/auto-outlook/types";
import type { AutoOutlookState } from "./use-auto-outlook";

export interface Followed {
  /** The opened area as it's drawn now; null when nothing drawn covers it any more, or the outlook can't be had. */
  area: AutoArea | null;
  /** Every outline it has had since it was opened, the newest first: a warning about any of that ground stays in the text. */
  had: readonly AutoArea[];
}
const NOT_FOLLOWED: Followed = { area: null, had: [] };

/** One step: from the outlines so far and what's drawn now. */
export function follow(id: string, had: readonly AutoArea[], state: AutoOutlookState): Followed {
  const last = had[0];
  const area = state.areas.find((a) => a.id === (last?.id ?? id)) ?? (last ? successor(last, state.areas) : null);
  return { area, had: !area || area === last ? had : [area, ...had.filter((a) => a.id !== area.id)] };
}

/** The area somebody opened, through the hourly files, which name their areas anew. `id`: the one picked, null without. */
export function useFollowedArea(id: string | null, state: AutoOutlookState): Followed {
  const [kept, setKept] = useState<{ id: string | null; had: readonly AutoArea[] }>({ id: null, had: NOT_FOLLOWED.had });
  const followed = id == null ? NOT_FOLLOWED : follow(id, kept.id === id ? kept.had : NOT_FOLLOWED.had, state);
  if (kept.id !== id || kept.had !== followed.had) setKept({ id, had: followed.had });
  return followed;
}
