"use client";

import { AppWindow, Check, ChevronRight, Loader2, Lock, TriangleAlert } from "lucide-react";
import { useId } from "react";
import type { AirPartName } from "@/lib/broadcast/layout";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAirStore } from "@/store/air-store";
import { useAppStore } from "@/store/app-store";
import { useBroadcastStore, type BroadcastFormat, type BroadcastParts } from "@/store/broadcast-store";
import { useMapStyleStore } from "@/store/map-style-store";
import { Toggle } from "../../ui/toggle";
import { Segmented } from "../../ui/segmented";
import { Head } from "../control-bits";
import { switchPart, useDeskUi, waitsFor, type DeskPanel } from "../desk-ui";
import { scenesNote, StationControls } from "../look-pages";
import { canOpenPicture, useTall } from "../picture-window";
import { useReady, type ReadyItem } from "../ready";
import { SamplePicture } from "../sample-picture";
import { useDarkMap, useStudioMaybe } from "../studio";
import { useGoOnAir } from "./go-on-air";

/** What the large picture shows: the samples, or the map as it is now. */
export type Shown = "storm" | "quiet" | "now";

const open = (panel: DeskPanel) => useDeskUi.getState().openPanel(panel);

/** Where a click on the picture leads. */
export function openPart(part: AirPartName) {
  if (part === "warning" || part === "own" || part === "place") return open("warning");
  if (part === "ticker") return open("ticker");
  useDeskUi.getState().openPanel(null);
  requestAnimationFrame(() => {
    const el = document.getElementById(part === "station" ? "air-station-name" : `air-row-${part}`);
    const to = el?.matches("input") ? el : el?.querySelector<HTMLElement>("[role=switch]");
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    to?.focus({ preventScroll: true });
  });
}

/** The colors of the map everything stands on. */
function useGround() {
  const satellite = useAppStore((s) => s.radar.satelliteMap);
  const setRadar = useAppStore((s) => s.setRadar);
  const setStyle = useMapStyleStore((s) => s.setStyle);
  const dark = useDarkMap(false);
  const value: "light" | "dark" | "satellite" = satellite ? "satellite" : dark ? "dark" : "light";
  const set = (v: typeof value) => {
    if (v === "satellite") return setRadar({ satelliteMap: true });
    if (satellite) setRadar({ satelliteMap: false });
    // A light map can be another one than the plain light one.
    if ((v === "dark") !== dark) setStyle({ basemap: v });
  };
  return { value, set };
}

export function SetupHead({ shown, onShow }: { shown: Shown; onShow: (s: Shown) => void }) {
  const t = useT();
  const { value, set } = useGround();
  return (
    <div className="flex min-h-[38px] flex-wrap items-center gap-x-2.5 gap-y-1.5">
      <h2 className="text-base leading-6 font-[650]">{t("Your picture")}</h2>
      <p className="mr-auto text-[13.5px] leading-[19px] text-ink-2">
        {shown === "now" ? (
          t("Real radar and warnings.")
        ) : (
          <>
            <span className="pointer-coarse:hidden">{t("Click a part of it to change it.")}</span>
            <span className="hidden pointer-coarse:inline">{t("Tap a part of it to change it.")}</span>
          </>
        )}
      </p>
      <Segmented<Shown>
        ariaLabel={t("Show it")}
        value={shown}
        onChange={onShow}
        options={[
          { value: "storm", label: t("Storm") },
          { value: "quiet", label: t("Quiet day") },
          { value: "now", label: t("Right now") },
        ]}
      />
      <Segmented
        ariaLabel={t("The map")}
        value={value}
        onChange={set}
        options={[
          { value: "light", label: t("Light") },
          { value: "dark", label: t("Dark") },
          { value: "satellite", label: t("Satellite") },
        ]}
      />
    </div>
  );
}

export function Caption({ title, note }: { title: string; note?: string }) {
  return (
    <p className="mb-[7px] flex min-w-0 items-baseline gap-2 text-[13.5px] leading-5 font-[650] text-ink">
      <span className="shrink-0">{title}</span>
      {note && <span className="truncate text-[13px] font-normal text-ink-2">{note}</span>}
    </p>
  );
}

/** The other ways viewers see it, and what's still missing before going on air. */
export function SetupFoot({ dark, wide }: { dark: boolean; /** Room for three in a row. */ wide: boolean }) {
  const t = useT();
  return (
    <div className={cn("grid gap-4", wide ? "grid-cols-3" : "sm:grid-cols-2")}>
      {wide && (
        <div className="min-w-0">
          <Caption title={t("In a small video on a phone")} />
          <SamplePicture kind="storm" dark={dark} label={t("The storm picture as small as on a phone")} />
        </div>
      )}
      <div className="min-w-0">
        <Caption title={t("On a quiet day")} />
        <SamplePicture kind="quiet" dark={dark} label={t("The picture on a day without warnings")} />
      </div>
      <Checklist />
    </div>
  );
}

const MARK: Record<ReadyItem["state"], React.ReactNode> = {
  ok: <Check className="size-[18px] shrink-0 text-go" strokeWidth={3} aria-hidden />,
  wait: <Loader2 className="size-[18px] shrink-0 animate-spin text-ink-3" aria-hidden />,
  bad: <TriangleAlert className="size-[18px] shrink-0 text-caution" aria-hidden />,
};

function Checklist() {
  const t = useT();
  const ready = useReady();
  const format = useBroadcastStore((s) => s.format);
  const set = useBroadcastStore((s) => s.set);
  return (
    <section aria-label={t("Ready to go on air")} className="min-w-0">
      <Caption title={t("Ready to go on air")} />
      <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-control)] border border-line-strong bg-surface-1 text-[14.5px]">
        {ready.map((r) => {
          const row = "flex min-h-[42px] w-full items-center gap-2.5 px-3 text-left pointer-coarse:min-h-12";
          const words = (
            <>
              {MARK[r.state]}
              <span className="min-w-0 flex-1 py-1 leading-[18px] font-semibold text-ink">{r.label}</span>
              <span className="max-w-[50%] shrink-0 truncate text-[13.5px] text-ink-2">{r.value}</span>
            </>
          );
          return (
            <li key={r.id}>
              {r.id === "place" ? (
                <button type="button" className={cn(row, "hover:bg-surface-2")} onClick={() => useAppStore.getState().setPaletteOpen(true)}>
                  {words}
                  <ChevronRight className="size-4 shrink-0 text-ink-2" aria-hidden />
                </button>
              ) : r.id === "size" ? (
                <label className={cn(row, "relative")}>
                  {MARK.ok}
                  <span className="shrink-0 font-semibold text-ink">{r.label}</span>
                  <select value={format} onChange={(e) => set({ format: e.target.value as BroadcastFormat })} className="ml-auto h-8 min-w-0 shrink rounded-[var(--radius-control)] border border-line-strong bg-surface-1 px-1.5 text-[13.5px] text-ink pointer-coarse:h-11 pointer-coarse:text-base">
                    <option value="auto">{t("Fits its window")}</option>
                    <option value="wide">{t("Wide")}</option>
                    <option value="tall">{t("Vertical")}</option>
                  </select>
                </label>
              ) : (
                <div className={row}>{words}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Row({ id, name, note, waiting, on, onChange, to }: { id?: string; name: string; note: string; /** What it needs before it shows, said in place of the note while it's on. */ waiting?: string | false; /** Null: always on. Undefined: not something to switch. */ on?: boolean | null; onChange?: (on: boolean) => void; to?: DeskPanel }) {
  const t = useT();
  const noteId = useId();
  return (
    <div id={id} className="flex min-h-[41px] items-center gap-3 px-3 py-0.5 pointer-coarse:min-h-12">
      {on === null && (
        <span className="grid w-9 shrink-0 place-items-center text-ink-2 pointer-coarse:w-11">
          <Lock className="size-4" aria-hidden />
        </span>
      )}
      {on != null && onChange && <Toggle hideLabel label={name} checked={on} onChange={onChange} waiting={waiting} noteId={noteId} />}
      <p className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2.5 py-1 leading-[19px]">
        <span className="text-[14.5px] font-semibold text-ink">{name}</span>
        <span id={noteId} className="text-[13px] text-ink-2">
          {(on && waiting) || note}
        </span>
      </p>
      {to && (
        <button type="button" aria-label={t("Change: {part}", { part: name })} onClick={() => open(to)} className="-mr-1.5 flex min-h-9 shrink-0 items-center gap-0.5 rounded-[var(--radius-control)] px-1.5 text-[13.5px] font-semibold text-accent hover:bg-surface-2 pointer-coarse:min-h-11">
          {t("Change")}
          <ChevronRight className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

/** Beside the pictures: the station, and everything that can be on the picture. */
export function SetupSide() {
  const t = useT();
  const s = useBroadcastStore();
  const tracks = useAppStore((a) => a.radar.showTracks);
  const map = !!useStudioMaybe();
  const tall = useTall();
  const part = (p: keyof BroadcastParts) => ({ on: s.parts[p], onChange: (on: boolean) => switchPart(p, on) });
  const path = waitsFor("path", s.parts, tracks);
  // A wide picture has the sign on the station's plate.
  const setLive = (live: boolean) => {
    s.set({ live });
    if (live && !tall) s.setPart("bug", true);
  };
  return (
    <div className="space-y-3 pb-3">
      <StationControls />
      <section aria-labelledby="air-parts" className="border-t border-line-strong pt-2">
        <Head id="air-parts" title={t("On the picture")} />
        <div className="mt-1 divide-y divide-line overflow-hidden rounded-[var(--radius-control)] border border-line-strong bg-surface-1">
          <Row name={t("Warning")} note={t("Words, colors, size, shape")} {...part("lower")} to="warning" />
          <Row id="air-row-counts" name={t("Counts")} note={t("Tornado, severe, flash flood")} {...part("counts")} />
          <Row name={t("Ticker")} note={t("Your message, colors, speed")} {...part("ticker")} to="ticker" />
          <Row id="air-row-clock" name={t("Clock")} note={t("Time, zone and date")} {...part("clock")} />
          <Row name={t("Storm path")} note={t("Our estimate, always dashed")} waiting={!map ? t("Only on the radar map") : path === "warning" ? t("Shows with Warning, which is off") : path === "tracks" && t("Storm tracks are off in Layers")} {...part("path")} />
          <Row name={t("Rotation (TVS)")} note={map ? t("Pink triangle, from the radar") : t("In panels with storm cells on")} on={s.signs.showTvs} onChange={(showTvs) => s.setSigns({ showTvs })} />
          <Row name={t("Drawing")} note={t("What you draw on the map")} waiting={!map && t("Only on the radar map")} {...part("drawing")} />
          <Row name={t("LIVE sign")} note={t("Only with the newest scan")} waiting={!tall && !s.parts.bug && t("Shows with Station, which is off")} on={s.live} onChange={setLive} />
          <Row name={t("Radar time, REPLAY")} note={t("Always on")} on={null} />
          <Row name={t("Scenes and tour")} note={scenesNote(s.scenes.length, s.tourSeconds, t)} to="scenes" />
          <Row name={t("Open here at start")} note={t("When Storm Central opens")} on={s.boot} onChange={(boot) => s.set({ boot })} />
        </div>
      </section>
    </div>
  );
}

/** The large button, always in sight under the settings. */
export function GoOnAirButton() {
  const t = useT();
  const { go } = useGoOnAir();
  const since = useAirStore((s) => s.since);
  const setTab = useDeskUi((s) => s.setTab);
  const live = since != null;
  return (
    <button type="button" onClick={live ? () => setTab("run") : go} className="flex min-h-14 w-full items-center gap-3 rounded-[var(--radius-control)] bg-accent px-4 text-left text-surface-1 transition-opacity hover:opacity-90">
      <AppWindow className="size-[21px] shrink-0" aria-hidden />
      <span className="text-lg leading-6 font-[650] whitespace-nowrap">{live ? t("Back to the controls") : t("Go on air")}</span>
      <span className="ml-auto text-right text-[13.5px] leading-[18px]">{live ? t("You're on air. Changes show at once.") : canOpenPicture() ? t("The picture opens in its own window") : t("The picture and its buttons share this screen")}</span>
    </button>
  );
}
