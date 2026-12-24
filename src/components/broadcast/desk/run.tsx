"use client";

import { Clapperboard, Hand, History, Layers, MapPin, MessageSquare, Pencil, Rotate3d } from "lucide-react";
import { useMapTilt } from "@/hooks/use-map-tilt";
import { useMediaQuery } from "@/hooks/use-media-query";
import { proView } from "@/lib/broadcast/pro-view";
import { useT } from "@/lib/i18n/use-t";
import { useAirStore } from "@/store/air-store";
import { useAppStore } from "@/store/app-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { useDrawStore } from "@/store/draw-store";
import { Segmented } from "../../ui/segmented";
import { Control, Head } from "../control-bits";
import { toggleDrawing, toggleHeld, useDeskUi } from "../desk-ui";
import { DrawBar } from "../draw-bar";
import { LeadControls } from "../lead-controls";
import { LoopBar } from "../loop-controls";
import { PictureControls } from "../picture-controls";
import { usePicture } from "../picture-window";
import { SceneControls } from "../scene-controls";
import { useStudioMaybe } from "../studio";
import { tiltMap } from "../use-air-link";

const ICON = "size-[18px] shrink-0";

/** The radar map or Professional mode's panels, while Professional mode is on in Settings. */
export function ViewSwitch() {
  const t = useT();
  const professional = useAppStore((s) => s.professional);
  const saved = useBroadcastStore((s) => s.proView);
  const set = useBroadcastStore((s) => s.set);
  const view = proView(professional, saved);
  if (!view.available) return null;
  return (
    <Segmented<"map" | "pro">
      ariaLabel={t("On air")}
      value={view.on ? "pro" : "map"}
      onChange={(v) => set({ proView: v === "pro" })}
      options={[
        { value: "map", label: t("Radar map") },
        { value: "pro", label: t("Pro panels") },
      ]}
    />
  );
}

/** Over the preview: what it is, holding it, and its shape. */
export function RunHead() {
  const t = useT();
  const map = !!useStudioMaybe();
  const held = useAirStore((s) => s.held);
  const since = useAirStore((s) => s.since);
  const lost = usePicture((s) => s.state === "lost");
  const format = useBroadcastStore((s) => s.format);
  const set = useBroadcastStore((s) => s.set);
  return (
    <div className="flex min-h-[38px] flex-wrap items-center gap-x-2.5 gap-y-1.5">
      <h2 className="text-base leading-6 font-[650]">{held && map ? t("The next picture") : since == null || lost ? t("What viewers will see") : t("What viewers see")}</h2>
      <p className="mr-auto text-[13.5px] leading-[19px] text-ink-2">{held && map ? t("Viewers still see the held one.") : t("These controls are never in it.")}</p>
      {map && (
        <Control icon={<Hand className={ICON} aria-hidden />} cap="H" on={held} onClick={toggleHeld} className="min-h-[38px]">
          {held ? t("Let it go on") : t("Hold the picture")}
        </Control>
      )}
      <ViewSwitch />
      <Segmented<"wide" | "tall">
        ariaLabel={t("Picture size")}
        value={format === "tall" ? "tall" : "wide"}
        onChange={(v) => set({ format: v })}
        options={[
          { value: "wide", label: t("Wide") },
          { value: "tall", label: t("Vertical") },
        ]}
      />
    </div>
  );
}

/** Under the preview: the loop, the scenes, or the drawing bar in their place. */
export function RunFoot() {
  const t = useT();
  const map = !!useStudioMaybe();
  const drawing = useDrawStore((s) => s.open);
  if (!map) return <p className="note">{t("Scenes, the loop, drawing and exports belong to the radar map. They're back with it.")}</p>;
  if (drawing) return <DrawBar />;
  return (
    <div className="space-y-3.5">
      <LoopBar />
      <SceneControls />
    </div>
  );
}

function Tools({ onExport }: { onExport: () => void }) {
  const t = useT();
  const studio = useStudioMaybe();
  const map = !!studio;
  const tilt = useMapTilt(studio?.map ?? null);
  const drawing = useDrawStore((s) => s.open);
  const archived = useAppStore((s) => s.archiveAt != null);
  const openPanel = useDeskUi((s) => s.openPanel);
  return (
    <section aria-labelledby="air-tools">
      <Head id="air-tools" title={t("Tools")} />
      <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-[7px]">
        {map && (
          <>
            <Control icon={<Pencil className={ICON} aria-hidden />} cap="D" on={drawing} onClick={toggleDrawing}>
              {t("Draw")}
            </Control>
            <Control icon={<Layers className={ICON} aria-hidden />} cap="L" onClick={() => openPanel("layers")}>
              {t("Layers, plugins")}
            </Control>
            <Control icon={<Clapperboard className={ICON} aria-hidden />} cap="E" onClick={onExport}>
              {t("Export a video")}
            </Control>
          </>
        )}
        <Control icon={<MessageSquare className={ICON} aria-hidden />} cap="M" onClick={() => openPanel("ticker")}>
          {t("Ticker message")}
        </Control>
        <Control icon={<MapPin className={ICON} aria-hidden />} onClick={() => useAppStore.getState().setPaletteOpen(true)}>
          {t("Another place")}
        </Control>
        {map && (
          <Control icon={<History className={ICON} aria-hidden />} on={archived} onClick={() => openPanel("replay")}>
            {t("Replay an old storm")}
          </Control>
        )}
        {tilt && (
          <Control icon={<Rotate3d className={ICON} aria-hidden />} onClick={() => tiltMap(tilt)}>
            {tilt.flat ? t("Tilt the map") : t("Flat again, north up")}
          </Control>
        )}
      </div>
      <p className="note mt-2">{t("Letter keys rest while you draw or type.")}</p>
    </section>
  );
}

/** Beside the preview: what leads, what's on the picture, and the tools. */
export function RunSide({ onExport }: { onExport: () => void }) {
  const roomy = useMediaQuery("(min-height: 860px)");
  return (
    <div className="[&>*+*]:mt-2.5 [&>*+*]:border-t [&>*+*]:border-line-strong [&>*+*]:pt-2">
      <LeadControls rows={roomy ? 3 : 2} />
      <PictureControls />
      <Tools onExport={onExport} />
    </div>
  );
}
