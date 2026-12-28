"use client";

import { useSoon } from "@/hooks/use-soon";
import type { WeatherAlert } from "@/lib/api/types";
import type { RadarData } from "../../radar/use-radar-data";
import { CountyNamesLayer } from "./county-names-layer";
import { ExitsLayer } from "./exits-layer";
import { LayerPart } from "./layer-part";

/** The dark map's blue land and town lights: once the map and its radar are there. */
const night = () => import("./night-layer").then((m) => m.NightLayer);

/**
 * What the radar map gets after its first picture, whoever has it open, but not on air: the counties, the exits of the roads
 * through a warning, and the dark map's night. One file: as two, the build put the questions the names share
 * (hooks/later-queries) into each, and each would have a line in what every start loads.
 */
export function QuietLayers({ alert, d }: { alert: WeatherAlert | null; d: RadarData }) {
  const soon = useSoon();
  return (
    <>
      <CountyNamesLayer alert={alert} />
      <ExitsLayer alert={alert} />
      <LayerPart load={night} on={soon} props={{ d }} />
    </>
  );
}
