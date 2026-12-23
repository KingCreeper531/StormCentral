"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { useSize } from "@/hooks/use-height";
import { usePlaceZone } from "@/hooks/use-place-zone";
import { overlayInsets } from "@/lib/broadcast/pro-view";
import { useT } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import type { PanelLoop } from "../pro/professional-workspace";
import { AirPicture } from "./air-picture";
import { BroadcastControls } from "./broadcast-controls";
import { BroadcastDialog } from "./broadcast-dialog";
import { useAir } from "./use-air";

function Loading() {
  const t = useT();
  return (
    <div className="grid h-full place-items-center">
      <p className="label">{t("Loading map")}</p>
    </div>
  );
}

const ProfessionalWorkspace = dynamic(() => import("../pro/professional-workspace").then((m) => m.ProfessionalWorkspace), { ssr: false, loading: Loading });

/** Room for the control bar along the top (touch screens' buttons are taller), so it never covers the workspace's toolbar. */
const CONTROLS_CLEARANCE = 64;

const NO_SCANS: PanelLoop = { playing: true, newest: null };

/**
 * Broadcast mode's Pro view: Professional mode's panels in place of the
 * radar map, under the same on-air graphics. The workspace sits between the
 * graphics along the top and the warning's box and the strip along the
 * bottom, so its toolbars and readout stay in reach. Its panels say their
 * radar's time and colours themselves. Scenes, loop exports and the layers
 * menu are the map's, so they wait for the way back.
 */
export function BroadcastProStage({ onExit }: { onExit: () => void }) {
  const t = useT();
  const loc = useAppStore((s) => s.location);
  const timeZone = usePlaceZone() ?? undefined;
  const [settings, setSettings] = useState(false);
  const [panels, setPanels] = useState<PanelLoop>(NO_SCANS);
  const [sizeRef, size] = useSize<HTMLDivElement>();

  const name = loc.name === "My location" ? t(loc.name) : loc.name;
  const place = useMemo(() => ({ lat: loc.lat, lon: loc.lon, name }), [loc.lat, loc.lon, name]);
  const { layout, format } = useAir({ map: null, loop: null, panels, family: "reflectivity", place, openingZoom: 6, scene: null, timeZone, dark: true, size });
  const insets = overlayInsets((layout?.taken ?? []).map((b) => ({ top: b.y * format.k, height: b.h * format.k })), size.height);

  return (
    <>
      <div className="absolute inset-x-0" style={{ top: Math.max(insets.top, CONTROLS_CLEARANCE), bottom: insets.bottom }}>
        <ProfessionalWorkspace onLoop={setPanels} />
      </div>
      <AirPicture layout={layout} sizeRef={sizeRef} />
      <BroadcastControls onSettings={() => setSettings(true)} onExit={onExit} />
      <BroadcastDialog open={settings} onClose={() => setSettings(false)} />
    </>
  );
}
