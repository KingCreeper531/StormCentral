"use client";

import { useEffect, useMemo, useState } from "react";
import { useSize } from "@/hooks/use-height";
import { usePart } from "@/hooks/use-part";
import { usePlaceZone } from "@/hooks/use-place-zone";
import { overlayInsets } from "@/lib/broadcast/pro-view";
import { useT } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import type { PanelLoop } from "../pro/professional-workspace";
import { PartFailed } from "../ui/part-failed";
import { AirPicture } from "./air-picture";
import { NOTHING_SHARED, useAirShared } from "./air-shared";
import { useAir } from "./use-air";

function Loading() {
  const t = useT();
  return (
    <div className="grid h-full place-items-center">
      <p className="label">{t("Loading map")}</p>
    </div>
  );
}

// Not next/dynamic: a file that can't be loaded would take the page on air down with it.
const loadWorkspace = () => import("../pro/professional-workspace").then((m) => m.ProfessionalWorkspace);

/** Narrower than this, the toolbars of the workspace leave its panels no room. In the preview they're drawn smaller instead, as they are in the picture's window. */
const PANELS_WIDTH = 1400;

const NO_SCANS: PanelLoop = { playing: true, newest: null };

/**
 * The Pro view: Professional mode's panels in place of the radar map, under
 * the same on-air graphics. The workspace sits between the graphics along the
 * top and the warning's box and the strip along the bottom, so its toolbars
 * and readout stay in reach. Its panels say their radar's time and colors
 * themselves. Scenes, exports, the layers and "Hold the picture" are the
 * map's, so they wait for the way back.
 */
export function AirPanels({
  workspace,
  preview = false,
  clearance = 0,
  below = 0,
  onNewest,
  elsewhere,
}: {
  /** The picture's own workspace (airWorkspace); without one the panels are this tab's. */
  workspace?: string;
  /** The controls' small picture. */
  preview?: boolean;
  /** Kept free along the top, for a control bar. */
  clearance?: number;
  /** Covered by buttons at the foot. */
  below?: number;
  onNewest?: (at: number | null) => void;
  /** The panels are in the picture's window, with this newest scan: here only the words over them, one set of radars is enough. */
  elsewhere?: { newest: number | null };
}) {
  const t = useT();
  const loc = useAppStore((s) => s.location);
  const timeZone = usePlaceZone() ?? undefined;
  const rotations = useBroadcastStore((s) => s.signs.showTvs);
  const [own, setPanels] = useState<PanelLoop>(NO_SCANS);
  const newest = elsewhere?.newest ?? null;
  const panels = useMemo<PanelLoop>(() => (elsewhere ? { playing: true, newest } : own), [elsewhere, newest, own]);
  const [sizeRef, size] = useSize<HTMLDivElement>();
  const { Part: Workspace, failed, gone, retry } = usePart(loadWorkspace, !elsewhere);

  const name = loc.name === "My location" ? t(loc.name) : loc.name;
  const place = useMemo(() => ({ lat: loc.lat, lon: loc.lon, name }), [loc.lat, loc.lon, name]);
  const { lead, warnings, state, nearby, timeZone: zone, layout, format } = useAir({ map: null, loop: null, panels, family: "reflectivity", place, openingZoom: 6, scene: null, timeZone, dark: true, size });
  const insets = overlayInsets((layout?.taken ?? []).map((b) => ({ top: b.y * format.k, height: b.h * format.k })), size.height);
  const shrink = preview && size.width > 0 ? Math.min(1, size.width / PANELS_WIDTH) : 1;
  // For the controls; there's no map to mark.
  useEffect(() => {
    useAirShared.setState({ lead, warnings, state, nearby, timeZone: zone });
  }, [lead, warnings, state, nearby, zone]);
  useEffect(() => () => useAirShared.setState(NOTHING_SHARED, true), []);
  const heard = useMemo(
    () => (l: PanelLoop) => {
      setPanels(l);
      onNewest?.(l.newest);
    },
    [onNewest],
  );

  return (
    <div className="absolute inset-0 isolate overflow-hidden">
      <div className="absolute inset-x-0" style={{ top: Math.max(insets.top, clearance), bottom: Math.max(insets.bottom, below) }}>
        {elsewhere ? (
          <div className="grid h-full place-items-center bg-canvas p-6 text-center">
            <p className="text-[15px] font-semibold text-ink-2">{t("The panels are in the picture's window. Change them there.")}</p>
          </div>
        ) : (
          <div className="origin-top-left" style={{ width: `${100 / shrink}%`, height: `${100 / shrink}%`, transform: shrink < 1 ? `scale(${shrink})` : undefined }}>
            {Workspace ? <Workspace workspace={workspace} onLoop={heard} rotations={rotations} /> : failed ? <PartFailed text={t("{page} couldn't be loaded. Check your connection.", { page: t("Pro panels") })} gone={gone} onRetry={retry} className="h-full" /> : <Loading />}
          </div>
        )}
      </div>
      <AirPicture layout={layout} sizeRef={sizeRef} />
    </div>
  );
}
