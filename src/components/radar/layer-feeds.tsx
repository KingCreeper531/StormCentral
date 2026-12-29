"use client";

import { MODEL_OFF } from "@/lib/model-fields/state";
import { LayerPart } from "../map/layers/layer-part";
import type { RadarData } from "./use-radar-data";

const modelFeed = () => import("./model-field-parts").then((m) => m.ModelFieldFeed);
const autoOutlookFeed = () => import("./few-parts").then((m) => m.AutoOutlookFeed);

/**
 * What gets the data of two layers few have on, the forecast model's map and the automatic outlook. It's in the files
 * that draw them, so it comes with their switches, and the map's notes say when those files don't come (map-notes).
 * Once: they tell the page's data (use-radar-data), and everything else reads it there.
 */
export function LayerFeeds({ data: d }: { data: RadarData }) {
  const { layers } = d;
  return (
    <>
      {/* Switched off it stays, and with it the hour somebody picked. */}
      <LayerPart load={modelFeed} on={layers.modelField !== "off" || d.model !== MODEL_OFF} props={{ field: layers.modelField, view: d.bbox, onState: d.setModel }} />
      <LayerPart load={autoOutlookFeed} on={d.autoOutlook.status !== "off"} props={{ onState: d.setAutoOutlook }} />
    </>
  );
}
