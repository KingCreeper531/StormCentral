"use client";

import { createContext, useContext } from "react";
import type { ValueScale } from "@/lib/pro/scales";
import type { ProSync } from "@/lib/pro/sync";
import type { LatLon } from "@/lib/geo";
import type { RadarFrame } from "@/lib/radar/frames";
import type { ProductFamily } from "@/lib/radar/products";

/** What the cursor readout needs from a pane to sample it. */
export interface PaneProbe {
  /** "P1 REF 0.5°". */
  label: string;
  family: ProductFamily | null;
  /** The frame on screen right now (follows the loop clock). */
  frame: () => RadarFrame | null;
  zoom: () => number;
  scale: (frame: RadarFrame) => ValueScale | null;
  /** Exact value text for decoded frames ("" = no echo, null = outside the data). */
  exact?: (frame: RadarFrame, lat: number, lon: number) => string | null;
}

/** Map clicks routed to the analysis tools. */
export interface ToolActions {
  sounding: (p: LatLon) => void;
  xsect: (p: LatLon) => void;
  vector: (p: LatLon) => void;
  toa: (p: LatLon) => void;
  /** WarnGen: place the storm (first click), then track it (a second click on another frame). */
  warngen: (p: LatLon) => void;
  /** The 3D volume view's spot. */
  volume: (p: LatLon) => void;
  selectAlert: (id: string) => void;
  /** A storm cell or a radar-detected rotation. */
  selectCell: (id: string) => void;
}

export interface ProContext {
  sync: ProSync;
  /** Pane id → sampler. Mutated in place: panes register and leave without re-rendering anyone. */
  probes: Map<string, PaneProbe>;
  tools: ToolActions;
  /** Opens the side panel with the radar layers, for a panel of the map. Pop-out windows have no side panel. */
  openLayers?: (pane: string) => void;
  /** Panels in other windows run on this window's loop, so it keeps going even while this window is hidden. */
  followed: boolean;
  /** Viewers see the panels (Broadcast mode): what's only for the person at the controls isn't said in them. */
  onAir?: boolean;
}

const Ctx = createContext<ProContext | null>(null);
export const ProProvider = Ctx.Provider;

export function usePro(): ProContext {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePro outside the Professional workspace");
  return v;
}
