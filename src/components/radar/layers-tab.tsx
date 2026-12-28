"use client";

import { memo, useContext, useMemo } from "react";
import { placeOf } from "@/lib/auto-outlook/words";
import { useT } from "@/lib/i18n/use-t";
import type { ArchiveEvent } from "@/lib/radar/archive-events";
import type { LayerFor } from "@/lib/radar/layers-search";
import { familiesAvailable } from "@/lib/radar/products";
import { cn } from "@/lib/utils";
import { issuedIn } from "@/lib/weather/view";
import { Found, FoundContext } from "../ui/found";
import { Toggle } from "../ui/toggle";
import { SHORT_QUERY } from "./column-size";
import { untilThere } from "@/lib/until-there";
import { later } from "../ui/later";
import { useAppStore } from "@/store/app-store";
import { useStormPathStore } from "@/store/storm-path-store";
import { PanelBoundary } from "../ui/panel-boundary";
import { useIsDesktop, useMediaQuery } from "@/hooks/use-media-query";
import { useHasNextHour } from "@/hooks/use-next-hour";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { useMapStyleStore } from "@/store/map-style-store";
import { BasemapChoice, MapStyleControls } from "../map/map-style-controls";
import { ArchivePicker } from "./archive-picker";
import { LayersSearch } from "./layers-search";
import { NextHour } from "./next-hour-parts";
import { Group, RadarControls } from "./radar-controls";
import type { SelectionKind } from "./radar-selection";
import type { RadarData } from "./use-radar-data";

// Its code and files come with the switch.
const PastInView = later(untilThere(() => import("./past-in-view").then((m) => m.PastInView)));

type Focus = (kind: SelectionKind, id: string, lon: number, lat: number) => void;

/** The automatic outlook's areas by name, each a way to its text. */
function AutoAreas({ data: d, onFocus }: { data: RadarData; onFocus: Focus }) {
  const t = useT();
  const { status, outlook, areas } = d.autoOutlook;
  if (status === "off") return null;
  // It comes a moment after the switch. Told then, in a region that was there before it.
  const told = status === "loading" ? "" : status !== "ready" ? t("Not available right now.") : areas.length ? t.plural(areas.length, "{n} area drawn", "{n} areas drawn") : t("No area drawn right now. Severe storms can still happen.");
  const said = (
    <p role="status" className={told && !areas.length ? "mt-1.5 text-sm leading-6 text-ink" : "sr-only"}>
      {told}
    </p>
  );
  if (!areas.length) return said;
  return (
    <>
    {said}
    <p className="label mt-1.5">{t("Updated {time}", { time: issuedIn(d.timeZone, outlook!.made, d.now, t) })}</p>
    <ul className="mt-1 space-y-1">
      {areas.map((a) => {
        const middle = (i: 0 | 1) => a.ring.reduce((sum, p) => sum + p[i], 0) / a.ring.length;
        const place = placeOf(a, t);
        return (
          <li key={a.id}>
            <button type="button" onClick={() => onFocus("auto-outlook", a.id, middle(0), middle(1))} className="text-left text-[0.8125rem] leading-5 text-accent hover:underline pointer-coarse:min-h-11">
              {place.charAt(0).toUpperCase() + place.slice(1)}
            </button>
          </li>
        );
      })}
    </ul>
    </>
  );
}

const KINDS = [
  { family: "reflectivity", name: "Reflectivity", what: "Rain and hail" },
  { family: "velocity", name: "Velocity", what: "Wind" },
] as const;

/** Rain or wind, as in the Key (legend-card), but without what only Professional mode has. That one's code belongs to the page's start, and shared with this it made that larger. */
function RadarKind({ data: d }: { data: RadarData }) {
  const t = useT();
  const { family, isSite, farOff, unseen, available, productSite } = d.product;
  const has = familiesAvailable(available);
  return (
    <div role="group" aria-label={t("Radar product")} className="grid grid-cols-2 gap-0.5 rounded-[var(--radius-control)] border border-line bg-surface-2 p-0.5">
      {KINDS.map((k) => {
        const wind = k.family === "velocity";
        const srv = wind && family === "srv";
        const on = srv || k.family === family;
        const why = !wind ? null : d.archived ? t("Not in the archive") : farOff ? t(unseen ? "No radar here" : "Not here") : has.includes("velocity") ? null : t("Not from {site}", { site: productSite.icao });
        return (
          <button
            key={k.family}
            type="button"
            aria-pressed={on}
            disabled={!!why}
            onClick={() => d.setRadar(isSite || !wind ? { family: k.family } : { source: "site", family: k.family })}
            className={cn("min-h-[50px] min-w-0 rounded-[4px] border px-1 py-1 text-[min(0.875rem,17px)] leading-[1.286] font-semibold break-words text-ink transition-colors disabled:opacity-45", on ? "border-line-strong bg-surface-3" : "border-transparent")}
          >
            {t(k.name)}
            <span className="block text-[min(0.78125rem,15px)] leading-[1.28] font-normal text-ink-2">{why ?? (srv ? t("Storm-relative") : wind && !isSite ? `${t(k.what)}, ${productSite.icao}` : t(k.what))}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The radar's layers and the map style: the Layers tab, and Broadcast mode's layers menu. */
export const LayerControls = memo(function LayerControls({ data: d, onAir = false, short = false, onFocus }: { data: RadarData; /** A phone's: what a storm needs first, the rest in groups. */ short?: boolean; /** Broadcast mode's map. */ onAir?: boolean; onFocus?: Focus }) {
  const t = useT();
  const in3d = useMapStyleStore((s) => s.style.terrain3d);
  const setStyle = useMapStyleStore((s) => s.setStyle);
  // While somebody searches, every row stands once, in its own group.
  const searched = !!useContext(FoundContext);
  const first = short && !searched && {
    kind: <RadarKind data={d} />,
    look: (
      <div className="border-t border-line pt-2.5">
        <BasemapChoice />
        <Toggle label={t("3D terrain")} checked={in3d} onChange={(terrain3d) => setStyle({ terrain3d })} />
      </div>
    ),
  };
  return (
    <>
      <RadarControls first={first || undefined} settings={d.radar} onChange={d.setRadar} site={d.product.site} available={d.product.available} location={d.loc} archived={d.archived} onAir={onAir} nextHour={<PanelBoundary name="next-hour-part"><NextHour as="part" data={d} /></PanelBoundary>} autoAreas={onFocus && <PanelBoundary name="auto-outlook-list"><AutoAreas data={d} onFocus={onFocus} /></PanelBoundary>} />
      <div className={cn("border-t border-line group-data-searched/layers:mt-5 group-data-searched/layers:pt-4 empty:hidden", !short && "mt-5 pt-4")}>
        <Group fold={short} title={t("Map style")}>
          <MapStyleControls zoom={d.zoom} onAir={onAir} />
        </Group>
      </div>
    </>
  );
});

/** Which rows are there, for the search above them: what this app has, and what Broadcast mode's picture leaves out. */
export function useLayersHere(onAir = false): ReadonlySet<LayerFor> {
  const chance = useHasNextHour();
  const on = useAppStore((s) => s.radar.showNextHour);
  return useMemo(() => {
    const here = new Set<LayerFor>();
    if (COMMUNITY_ENABLED) here.add("community");
    if (onAir) return here;
    here.add("live").add("archive");
    if (chance || on) here.add("next-hour");
    return here;
  }, [chance, on, onAir]);
}

/** Everything the map can show, how it looks, and a past date to look back at. */
export function LayersTab({ data: d, onEvent, onFocus }: { data: RadarData; onEvent: (e: ArchiveEvent) => void; onFocus: Focus }) {
  const t = useT();
  const past = useStormPathStore((s) => s.past);
  const desktop = useIsDesktop();
  const low = useMediaQuery(SHORT_QUERY);
  const phone = !desktop || low;
  const here = useLayersHere();
  return (
    <div className="p-4 md:px-6">
      {d.archived && d.radar.source === "site" && <p className="mb-4 text-xs text-ink-3">{t("Looking back shows the national mosaic. Professional mode has each radar's own scans.")}</p>}
      <LayersSearch here={here}>
        <LayerControls data={d} short={phone} onFocus={onFocus} />
        <div className={cn("border-t border-line group-data-searched/layers:mt-5 group-data-searched/layers:pt-4 empty:hidden", !phone && "mt-5 pt-4")}>
          <Group fold={phone} title={t("Radar archive")}>
            <Found is="Radar archive">
              <ArchivePicker timeZone={d.timeZone} onEvent={onEvent} />
            </Found>
            <Found is="Past tornadoes">
              <div>
                <Toggle label={t("Past tornadoes")} checked={past} onChange={useStormPathStore.getState().setPast} />
                <p className="label">{t("Where tornadoes went since 2008, as thin brown lines close in. Not today's. Dashed: only the start and end are known.")}</p>
                {past && <PanelBoundary name="past-in-view"><PastInView data={d} /></PanelBoundary>}
              </div>
            </Found>
          </Group>
        </div>
      </LayersSearch>
    </div>
  );
}
