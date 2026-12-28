"use client";

import { create } from "zustand";
import type { PathTown } from "@/lib/storm-path";

/**
 * The towns in each warned storm's path, by warning id, as the map's storm
 * path layer finds them (from the basemap's town labels) for the warning's
 * details to list, and what else is only on this screen and never saved.
 */
interface StormPathState {
  towns: Record<string, PathTown[]>;
  setTowns: (towns: Record<string, PathTown[]>) => void;
  /** The flood warning whose river is lit on the map (map/layers/river-layer). */
  river: string | null;
  setRiver: (river: string | null) => void;
  /** The past tornadoes are on the map (map/layers/past-paths-layer): off again with every visit, and nothing the other pages load. */
  past: boolean;
  setPast: (past: boolean) => void;
}

export const useStormPathStore = create<StormPathState>()((set) => ({
  towns: {},
  setTowns: (towns) => set({ towns }),
  river: null,
  setRiver: (river) => set({ river }),
  past: false,
  setPast: (past) => set({ past }),
}));
