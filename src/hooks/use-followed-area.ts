"use client";

import { useState } from "react";
import { successor } from "@/lib/auto-outlook/official";
import type { AutoArea } from "@/lib/auto-outlook/types";
import type { AutoOutlookState } from "./use-auto-outlook";

export interface Followed {
  /** The opened area as it's drawn now; null when nothing drawn covers it any more, or the outlook can't be had. */
  area: AutoArea | null;
  /** As it was last drawn: what's official about the place stays readable. */
  last: AutoArea | null;
}
export const NOT_FOLLOWED: Followed = { area: null, last: null };

/** One step: from what was followed and what's drawn now. */
export function follow(id: string, before: AutoArea | null, state: AutoOutlookState): Followed {
  const area = state.areas.find((a) => a.id === (before?.id ?? id)) ?? (before && successor(before, state.areas));
  return { area, last: area ?? before };
}

/** The area somebody opened, through the hourly files, which name their areas anew. `id`: the one picked, null without. */
export function useFollowedArea(id: string | null, state: AutoOutlookState): Followed {
  const [kept, setKept] = useState<{ id: string | null; last: AutoArea | null }>({ id: null, last: null });
  const followed = id == null ? NOT_FOLLOWED : follow(id, kept.id === id ? kept.last : null, state);
  if (kept.id !== id || kept.last !== followed.last) setKept({ id, last: followed.last });
  return followed;
}
