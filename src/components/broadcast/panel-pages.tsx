"use client";

import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import type { ArchiveEvent } from "@/lib/radar/archive-events";
import { cn } from "@/lib/utils";
import { useBroadcastStore } from "@/store/broadcast-store";
import { ArchivePicker } from "../radar/archive-picker";
import { LayersSearch } from "../radar/layers-search";
import { LayerControls, useLayersHere } from "../radar/layers-tab";
import { PluginsManager } from "../settings/addons-panel";
import { Button } from "../ui/button";
import { Segmented } from "../ui/segmented";
import { useDeskUi, type DeskPanel } from "./desk-ui";
import { WarningsPage } from "./lead-controls";
import { LookReset, MAX_SCENES, ScenesPage, StationControls, TickerPage, WarningLookPage } from "./look-pages";
import { PartTiles } from "./picture-controls";
import { useStudio, useStudioMaybe } from "./studio";
import { moveMap } from "./use-air-link";

/** The radar map's own layers, and the plugins. */
function LayersPage() {
  const t = useT();
  const studio = useStudioMaybe();
  const [tab, setTab] = useState<"layers" | "plugins">("layers");
  const here = useLayersHere(true);
  // Someone who has lightning on the radar page would think it's broken here.
  const bare = useBroadcastStore((s) => !Object.entries(s.signs).some(([sign, on]) => on && sign !== "showTvs"));
  return (
    <div className="space-y-4">
      <Segmented
        stretch
        ariaLabel={t("Layers and plugins")}
        value={tab}
        onChange={setTab}
        options={[
          { value: "layers", label: t("Layers") },
          { value: "plugins", label: t("Plugins") },
        ]}
      />
      {tab === "layers" && bare && <p className="note">{t("Lightning, storm cells, reports and radar sites are off on the picture, so it stays clear in a small video. Switch them on here if you want them.")}</p>}
      {tab === "plugins" ? (
        <PluginsManager />
      ) : (
        studio && (
          <LayersSearch here={here}>
            <LayerControls data={studio.data} onAir />
          </LayersSearch>
        )
      )}
    </div>
  );
}

/** An old storm on air, with REPLAY and its date over it. */
function ReplayPage() {
  const t = useT();
  const studio = useStudio();
  return (
    <div className="space-y-3.5">
      <p className="note">{t("Radar and warnings as they were. The picture says REPLAY with the date the whole time.")}</p>
      <ArchivePicker timeZone={studio.data.timeZone} onEvent={(e: ArchiveEvent) => moveMap(studio, { lat: e.lat, lon: e.lon, zoom: 7.4 })} />
    </div>
  );
}

function GraphicsPage() {
  return (
    <div className="space-y-4">
      <PartTiles />
      <StationControls />
    </div>
  );
}

const TITLE: Record<Exclude<DeskPanel, "more">, string> = {
  warnings: "All warnings",
  layers: "Layers and plugins",
  replay: "Replay an old storm",
  warning: "Warning or place",
  ticker: "Ticker",
  scenes: "Scenes and tour",
  graphics: "On the picture",
};

/** The pages that take the place of the controls beside the picture, each with the way back. */
export function PanelPage({ panel, className, oneWindow = false }: { panel: Exclude<DeskPanel, "more">; className?: string; oneWindow?: boolean }) {
  const t = useT();
  const openPanel = useDeskUi((s) => s.openPanel);
  const count = useBroadcastStore((s) => s.scenes.length);
  const back = useRef<HTMLButtonElement>(null);
  const close = () => openPanel(null);
  // The keyboard goes with it, and back to the button that opened it.
  useEffect(() => {
    const from = document.activeElement;
    back.current?.focus({ preventScroll: true });
    return () => {
      requestAnimationFrame(() => {
        const at = document.activeElement;
        if ((!at || at === document.body) && from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
      });
    };
  }, [panel]);
  return (
    <section
      aria-labelledby="air-panel"
      className={cn("flex min-h-0 flex-col", className)}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented) return;
        e.stopPropagation();
        close();
      }}
    >
      <header className="flex min-h-11 shrink-0 items-center gap-2 border-b border-line-strong pb-2">
        <Button ref={back} size="sm" variant="ghost" className="-ml-1.5 pl-1.5" onClick={close}>
          <ArrowLeft className="size-4" aria-hidden />
          {t("Back")}
        </Button>
        <h2 id="air-panel" className="min-w-0 flex-1 truncate text-[17px] leading-6 font-[650] text-ink">
          {oneWindow && panel === "warnings" ? t("Lead with") : t(TITLE[panel])}
        </h2>
        {(panel === "warning" || panel === "ticker") && <LookReset page={panel} />}
        {panel === "scenes" && <span className="text-[13.5px] font-semibold text-ink-2 tabular">{t("{n} of {total}", { n: count, total: MAX_SCENES })}</span>}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-0.5 pt-3.5 pb-6">
        {panel === "warnings" && <WarningsPage whole={oneWindow} />}
        {panel === "layers" && <LayersPage />}
        {panel === "replay" && <ReplayPage />}
        {panel === "warning" && <WarningLookPage />}
        {panel === "ticker" && <TickerPage />}
        {panel === "scenes" && <ScenesPage />}
        {panel === "graphics" && <GraphicsPage />}
      </div>
    </section>
  );
}
