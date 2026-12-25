"use client";

import { AppWindow, ChevronRight, Clapperboard, Ellipsis, EyeOff, Hand, History, Images, Layers, ListChecks, MapPin, Maximize, MessageSquare, Minimize, Pause, Pencil, Play, Repeat, RectangleVertical, Rotate3d, SkipForward, Square, SquareDashed, Type } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useHeight } from "@/hooks/use-height";
import { useMapTilt } from "@/hooks/use-map-tilt";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useNow } from "@/hooks/use-now";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAirStore } from "@/store/air-store";
import { useAppStore } from "@/store/app-store";
import { useBroadcastStore, type BroadcastFormat } from "@/store/broadcast-store";
import { useDrawStore } from "@/store/draw-store";
import { CommandPalette } from "../shell/command-palette";
import { AirExport } from "./air-export";
import { Control, KeyCap } from "./control-bits";
import { howLong } from "./desk/desk-bar";
import { ViewSwitch } from "./desk/run";
import { keysToPage, toggleDrawing, toggleHeld, togglePlaying, useDeskUi, type DeskPanel } from "./desk-ui";
import { DrawBar } from "./draw-bar";
import { LeadStepper } from "./lead-controls";
import { PanelPage } from "./panel-pages";
import { canOpenPicture } from "./picture-window";
import { AskEnd } from "./questions";
import { SceneButton, useSaveScene } from "./scene-controls";
import { useStudioMaybe } from "./studio";
import { useAirKeys } from "./use-air-keys";
import { tiltMap } from "./use-air-link";
import { stepScene, toggleTour } from "./use-scenes";
import { useStepScan } from "./use-step-scan";

/** How long the bar stays after the pointer rested. */
const BAR_MS = 3000;
/** A page nobody has touched is a picture someone captures: its buttons go by themselves. */
const UNTOUCHED_MS = 15_000;

export interface OneWindowProps {
  /** The buttons are there from the start: someone just went on air here. */
  open: boolean;
  full: boolean;
  onFull: () => void;
  onEnd: () => void;
  /** Moves the controls to a page of their own. */
  onOwnWindow: () => void;
  /** Window pixels at the foot that buttons cover. */
  onBelow: (px: number) => void;
}

/**
 * The picture and its controls in one window: on phones and tablets, in the
 * installed apps, where the browser blocks a second window, and when a
 * picture has lost its controls. Viewers see the buttons too, so they go
 * away: by themselves with a mouse, with "Hide these buttons" under a finger.
 */
export function OneWindow(props: OneWindowProps) {
  const touch = useMediaQuery("(pointer: coarse)");
  const studio = !!useStudioMaybe();
  const [exporting, setExporting] = useState(false);
  const question = useDeskUi((s) => s.question);
  const own = { ...props, onExport: () => setExporting(true) };
  return (
    <>
      {touch ? <TouchPanel {...own} /> : <PointerBar {...own} />}
      {studio ? <MapKeys on={!exporting} onFull={props.onFull} onExport={own.onExport} /> : <PanelKeys onFull={props.onFull} />}
      {studio && <AirExport open={exporting} onClose={() => setExporting(false)} />}
      <CommandPalette />
      {question === "end" && <AskEnd ownWindow={false} onEnd={props.onEnd} />}
    </>
  );
}

type Own = OneWindowProps & { onExport: () => void };

function MapKeys({ on, onFull, onExport }: { on: boolean; onFull: () => void; onExport: () => void }) {
  const { save } = useSaveScene();
  const stepScan = useStepScan();
  const palette = useAppStore((s) => s.paletteOpen);
  useAirKeys({ on: on && !palette, map: true, fullScreen: onFull, saveScene: save, exportVideo: onExport, stepScan });
  return null;
}
function PanelKeys({ onFull }: { onFull: () => void }) {
  const palette = useAppStore((s) => s.paletteOpen);
  useAirKeys({ on: !palette, map: false, fullScreen: onFull });
  return null;
}

const ICON = "size-[18px] shrink-0";

/** With a mouse: a bar along the top that shows while the pointer moves, and pages beside the picture. */
function PointerBar({ open, full, onFull, onOwnWindow, onExport }: Own) {
  const t = useT();
  const studio = !!useStudioMaybe();
  const { panel, openPanel, ask } = useDeskUi();
  const drawing = useDrawStore((s) => s.open);
  const { playing, tour, held } = useAirStore();
  const scenes = useBroadcastStore((s) => s.scenes.length);
  const [shown, setShown] = useState(open);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const poke = (e?: Event) => {
      // The other keys work without the bar: viewers needn't see it for a new scene.
      if (e instanceof KeyboardEvent && e.key !== "Tab") return;
      setShown(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setShown(false), BAR_MS);
    };
    if (open) poke();
    const events = ["pointermove", "pointerdown", "keydown"] as const;
    // Captured, so a click on the map counts too.
    events.forEach((e) => window.addEventListener(e, poke, true));
    return () => {
      events.forEach((e) => window.removeEventListener(e, poke, true));
      clearTimeout(timer.current);
    };
  }, [open]);
  const stays = panel != null || drawing;
  const small = "min-h-10 px-2.5 text-[14px]";
  return (
    <div className="pointer-events-none absolute inset-0 z-40 flex flex-col" onClick={keysToPage}>
      <div
        className={cn(
          "shrink-0 border-b border-line-strong bg-canvas px-3 py-2 text-ink transition-opacity duration-300 has-[:focus-visible]:opacity-100",
          shown || stays ? "pointer-events-auto opacity-100" : "opacity-0",
        )}
      >
        {drawing ? (
          <DrawBar />
        ) : (
          <div role="toolbar" aria-label={t("Broadcast controls")} className="flex flex-wrap items-center gap-1.5">
            {studio && (
              <>
                <Control className={small} icon={playing ? <Pause className={ICON} aria-hidden /> : <Play className={ICON} aria-hidden />} cap="Space" onClick={togglePlaying}>
                  {playing ? t("Pause") : t("Play")}
                </Control>
                <Control className={small} icon={<SkipForward className={ICON} aria-hidden />} cap="PgDn" disabled={!scenes} onClick={() => stepScene(1)}>
                  {t("Next scene")}
                </Control>
                <Control className={small} icon={<Repeat className={ICON} aria-hidden />} cap="T" on={tour} disabled={!scenes} onClick={toggleTour}>
                  {t("Tour")}
                </Control>
                <Control className={small} icon={<Hand className={ICON} aria-hidden />} cap="H" on={held} onClick={toggleHeld}>
                  {held ? t("Let it go on") : t("Hold the picture")}
                </Control>
                <Control className={small} icon={<Pencil className={ICON} aria-hidden />} cap="D" onClick={toggleDrawing}>
                  {t("Draw")}
                </Control>
                <Control className={small} icon={<Layers className={ICON} aria-hidden />} cap="L" on={panel === "layers"} onClick={() => openPanel(panel === "layers" ? null : "layers")}>
                  {t("Layers")}
                </Control>
              </>
            )}
            <Control className={small} icon={<SquareDashed className={ICON} aria-hidden />} on={panel === "warnings"} onClick={() => openPanel(panel === "warnings" ? null : "warnings")}>
              {t("Warnings")}
            </Control>
            <Control className={small} icon={<ListChecks className={ICON} aria-hidden />} on={panel === "graphics"} onClick={() => openPanel(panel === "graphics" ? null : "graphics")}>
              {t("On the picture")}
            </Control>
            <Control className={small} icon={<Ellipsis className={ICON} aria-hidden />} on={panel === "more"} aria-expanded={panel === "more"} onClick={() => openPanel(panel === "more" ? null : "more")}>
              {t("More")}
            </Control>
            <Control className={cn(small, "ml-auto border-nogo text-nogo")} icon={<Square className="size-4 shrink-0" strokeWidth={2.6} aria-hidden />} onClick={() => ask("end")}>
              {t("End broadcast")}
            </Control>
          </div>
        )}
      </div>
      {panel && (
        <div className="pointer-events-auto m-3 flex min-h-0 w-[min(400px,calc(100%-24px))] flex-1 flex-col self-end rounded-[var(--radius-panel)] border border-line-strong bg-canvas px-4 pt-2.5 text-ink shadow-[0_8px_30px_rgb(0_0_0/0.4)]">
          {panel === "more" ? <MorePage onExport={onExport} full={full} onFull={onFull} onOwnWindow={canOpenPicture() ? onOwnWindow : undefined} /> : <PanelPage panel={panel} oneWindow className="min-h-0 flex-1" />}
        </div>
      )}
    </div>
  );
}

/** A button for a thumb: the word under the icon. */
function Big({ icon, on, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: React.ReactNode; on?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn(
        "flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-[var(--radius-control)] border border-line-strong bg-surface-1 px-0.5 text-[13px] leading-4 font-semibold text-ink disabled:opacity-45",
        on && "border-accent text-accent shadow-[inset_0_0_0_1px_var(--color-accent)]",
      )}
      {...rest}
    >
      {icon}
      <span className="max-w-full truncate">{children}</span>
    </button>
  );
}

/** A phone lying on its side: there the buttons stand beside the picture, `BESIDE` wide, and it gets the rest (broadcast-page.tsx). */
export const useFlat = () => useMediaQuery("(orientation: landscape) and (max-height: 600px)");
export const BESIDE = "clamp(300px, 50%, 380px)";

/** Under a finger: a panel over the foot of the picture (beside it on a phone lying on its side, over the map on a tablet, never over the warning's box), gone until the picture is tapped. */
function TouchPanel({ open, full, onFull, onBelow, onExport }: Own) {
  const t = useT();
  const studio = !!useStudioMaybe();
  const { panel, openPanel, buttons: shown, showButtons: setShown } = useDeskUi();
  const drawing = useDrawStore((s) => s.open);
  const { playing, tour, scene, goScene, held, heldSince } = useAirStore();
  const scenes = useBroadcastStore((s) => s.scenes);
  const now = useNow(15_000);
  const flat = useFlat();
  const lying = useMediaQuery("(orientation: landscape)");
  const [ref, height] = useHeight<HTMLDivElement>();
  const main = !panel && !drawing;
  /** The pages are taller than the buttons: the picture doesn't move for them. */
  const [base, setBase] = useState(0);
  if (shown && main && height && height !== base) setBase(height);
  const below = shown && !lying ? base : 0;
  useEffect(() => onBelow(below), [below, onBelow]);

  const touched = useRef(open);
  useEffect(() => {
    const touch = () => (touched.current = true);
    window.addEventListener("pointerdown", touch, true);
    const timer = setTimeout(() => !touched.current && setShown(false), UNTOUCHED_MS);
    return () => {
      window.removeEventListener("pointerdown", touch, true);
      clearTimeout(timer);
    };
  }, [setShown]);
  useEffect(() => () => setShown(true), [setShown]);

  if (!shown)
    return (
      // For a keyboard or a screen reader; a finger taps the picture.
      <button type="button" onClick={() => setShown(true)} className="sr-only focus:not-sr-only focus:absolute focus:bottom-4 focus:left-1/2 focus:z-40 focus:-translate-x-1/2 focus:rounded-[var(--radius-control)] focus:bg-surface-1 focus:px-4 focus:py-3 focus:text-ink">
        {t("Show the buttons")}
      </button>
    );
  const icon = "size-5 @max-[16rem]:size-[22px] shrink-0";
  return (
    <div
      ref={ref}
      role="region"
      aria-label={t("Broadcast controls")}
      style={flat ? { width: BESIDE } : undefined}
      className={cn(
        // Its own width says how large the words may be: beside the picture, or on a tablet, it's much narrower than the window.
        "@container absolute z-40 flex flex-col border-line-strong bg-surface-2 px-[12px] pt-[10px] text-ink",
        flat
          ? "inset-y-0 right-0 overflow-y-auto border-l pr-[max(12px,env(safe-area-inset-right))] pb-3"
          : lying
            ? "top-[max(12px,env(safe-area-inset-top))] right-3 w-[420px] rounded-[var(--radius-panel)] border pb-3"
            : "inset-x-0 bottom-0 mx-auto max-w-[600px] border-t pb-[max(14px,env(safe-area-inset-bottom))] sm:rounded-t-[var(--radius-panel)] sm:border-x",
      )}
    >
      {drawing ? (
        <DrawBar touch />
      ) : panel ? (
        <div className="flex max-h-[min(66dvh,640px)] flex-col">{panel === "more" ? <MorePage onExport={onExport} full={full} onFull={onFull} /> : <PanelPage panel={panel} oneWindow className="min-h-0 flex-1" />}</div>
      ) : (
        <>
          {held && (
            <button type="button" onClick={toggleHeld} className="mb-2 flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-caution bg-[color-mix(in_srgb,var(--color-caution)_20%,var(--color-surface-1))] px-3 text-left text-[14px] leading-[18px] font-semibold">
              <span className="min-w-0 flex-1">{t("Picture held for {time}", { time: howLong(heldSince ?? now, now, t) })}</span>
              <span className="text-accent">{t("Let it go on")}</span>
            </button>
          )}
          <LeadStepper />
          {studio && scenes.length > 0 && (
            <ul aria-label={t("Scenes")} className="-mr-3 mt-[9px] flex gap-[9px] overflow-x-auto overscroll-x-contain p-[3px] pr-3">
              {scenes.map((s) => (
                <SceneButton key={s.id} scene={s} on={s.id === scene} onClick={() => goScene(s.id)} className="w-[86px]" />
              ))}
            </ul>
          )}
          <div className={cn("mt-[9px] grid gap-[7px]", studio ? "grid-cols-5" : "grid-cols-2")}>
            {studio && (
              <>
                <Big icon={playing ? <Pause className={icon} aria-hidden /> : <Play className={icon} aria-hidden />} onClick={togglePlaying}>
                  {playing ? t("Pause") : t("Play")}
                </Big>
                <Big icon={<Repeat className={icon} aria-hidden />} on={tour} disabled={!scenes.length} onClick={toggleTour}>
                  {t("Tour")}
                </Big>
                <Big icon={<Pencil className={icon} aria-hidden />} onClick={toggleDrawing}>
                  {t("Draw")}
                </Big>
                <Big icon={<Layers className={icon} aria-hidden />} onClick={() => openPanel("layers")}>
                  {t("Layers")}
                </Big>
              </>
            )}
            <Big icon={<ListChecks className={icon} aria-hidden />} onClick={() => openPanel("graphics")}>
              {t("Graphics")}
            </Big>
          </div>
          {/* One row at every text size: a second one makes the panel cover the time in the warning's box. */}
          <div className="mt-[7px] flex gap-[7px]">
            <button type="button" onClick={() => setShown(false)} className="flex min-h-[50px] min-w-0 flex-1 items-center justify-center gap-2.5 rounded-[var(--radius-control)] bg-accent px-3 text-base break-words font-semibold text-surface-1 @max-[16rem]:gap-[8px] @max-[16rem]:px-[10px] @max-[16rem]:text-[17px] @max-[16rem]:leading-[21px]">
              <EyeOff className={icon} aria-hidden />
              {t("Hide these buttons")}
            </button>
            <button type="button" onClick={() => openPanel("more")} className="flex min-h-[50px] items-center gap-2.5 rounded-[var(--radius-control)] border border-line-strong bg-surface-1 px-4 text-base font-semibold @max-[16rem]:gap-[8px] @max-[16rem]:px-[10px] @max-[16rem]:text-[17px] @max-[16rem]:leading-[21px]">
              <Ellipsis className={icon} aria-hidden />
              {t("More")}
            </button>
          </div>
          <p className="mt-[7px] text-center text-[13px] leading-4 text-ink-2">{t("Viewers see these too. Tap the picture to bring them back.")}</p>
        </>
      )}
    </div>
  );
}

function MoreRow({ icon, cap, children, note, on, end, onClick }: { icon: React.ReactNode; cap?: string; children: React.ReactNode; note?: string; on?: boolean; end?: boolean; onClick: () => void }) {
  return (
    <li>
      <button type="button" aria-pressed={on} onClick={onClick} className={cn("flex min-h-[46px] w-full items-center gap-3 px-3 text-left text-[15px] font-semibold hover:bg-surface-2 pointer-coarse:min-h-[50px]", end ? "text-nogo" : on ? "text-accent" : "text-ink")}>
        {icon}
        <span className="min-w-0 flex-1">
          <span className="block truncate">{children}</span>
          {note && <span className="block truncate text-[13px] leading-[17px] font-normal text-ink-2">{note}</span>}
        </span>
        {cap ? <KeyCap>{cap}</KeyCap> : <ChevronRight className="size-4 shrink-0 text-ink-2" aria-hidden />}
      </button>
    </li>
  );
}

/** Everything that doesn't fit beside the main buttons, and the end of the broadcast. */
function MorePage({ onExport, full, onFull, onOwnWindow }: { onExport: () => void; full: boolean; onFull: () => void; /** Where a second window can open. */ onOwnWindow?: () => void }) {
  const t = useT();
  const onMap = useStudioMaybe();
  const studio = !!onMap;
  const tilt = useMapTilt(onMap?.map ?? null);
  const { openPanel, ask } = useDeskUi();
  const held = useAirStore((s) => s.held);
  const format = useBroadcastStore((s) => s.format);
  const set = useBroadcastStore((s) => s.set);
  const { save, full: twelve } = useSaveScene();
  const [canFill] = useState(() => !!document.documentElement.requestFullscreen);
  const to = (panel: DeskPanel) => () => openPanel(panel);
  const then = (does: () => void) => () => {
    openPanel(null);
    does();
  };
  return (
    <section
      aria-label={t("More")}
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        openPanel(null);
      }}
    >
      <header className="flex min-h-11 shrink-0 items-center justify-between border-b border-line-strong pb-1.5">
        <h2 className="text-[17px] leading-6 font-[650]">{t("More")}</h2>
        <button type="button" autoFocus onClick={() => openPanel(null)} className="min-h-10 rounded-[var(--radius-control)] px-2 text-[15px] font-semibold text-accent pointer-coarse:min-h-11">
          {t("Done")}
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain py-3">
        <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-control)] border border-line-strong bg-surface-1">
          {studio && (
            <>
              <MoreRow icon={<Hand className={ICON} aria-hidden />} cap="H" on={held} onClick={then(toggleHeld)}>
                {held ? t("Let it go on") : t("Hold the picture")}
              </MoreRow>
              {!twelve && (
                <MoreRow icon={<Images className={ICON} aria-hidden />} cap="S" onClick={then(save)}>
                  {t("Save the view as a scene")}
                </MoreRow>
              )}
              <MoreRow icon={<Clapperboard className={ICON} aria-hidden />} cap="E" onClick={then(onExport)}>
                {t("Export a video")}
              </MoreRow>
            </>
          )}
          <MoreRow icon={<MapPin className={ICON} aria-hidden />} onClick={then(() => useAppStore.getState().setPaletteOpen(true))}>
            {t("Another place")}
          </MoreRow>
          {studio && (
            <MoreRow icon={<History className={ICON} aria-hidden />} onClick={to("replay")}>
              {t("Replay an old storm")}
            </MoreRow>
          )}
          {tilt && (
            <MoreRow icon={<Rotate3d className={ICON} aria-hidden />} onClick={then(() => tiltMap(tilt))}>
              {tilt.flat ? t("Tilt the map") : t("Flat again, north up")}
            </MoreRow>
          )}
          {canFill && (
            <MoreRow icon={full ? <Minimize className={ICON} aria-hidden /> : <Maximize className={ICON} aria-hidden />} cap="F" on={full} onClick={then(onFull)}>
              {t("Full screen")}
            </MoreRow>
          )}
          {onOwnWindow && (
            <MoreRow icon={<AppWindow className={ICON} aria-hidden />} onClick={onOwnWindow}>
              {t("Controls on their own page")}
            </MoreRow>
          )}
        </ul>
        <h3 className="text-[14px] font-[650]">{t("Set up")}</h3>
        <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-control)] border border-line-strong bg-surface-1">
          <MoreRow icon={<ListChecks className={ICON} aria-hidden />} note={t("Station, and what's on the picture")} onClick={to("graphics")}>
            {t("Graphics")}
          </MoreRow>
          <MoreRow icon={<Type className={ICON} aria-hidden />} note={t("Words, colors, size, shape")} onClick={to("warning")}>
            {t("Warning or place")}
          </MoreRow>
          <MoreRow icon={<MessageSquare className={ICON} aria-hidden />} cap="M" note={t("Your message, colors, speed")} onClick={to("ticker")}>
            {t("Ticker")}
          </MoreRow>
          <MoreRow icon={<Images className={ICON} aria-hidden />} onClick={to("scenes")}>
            {t("Scenes and tour")}
          </MoreRow>
          <li>
            <label className="flex min-h-[46px] items-center gap-3 px-3 text-[15px] font-semibold pointer-coarse:min-h-[50px]">
              <RectangleVertical className={ICON} aria-hidden />
              <span className="min-w-0 flex-1 truncate">{t("Picture size")}</span>
              <select value={format} onChange={(e) => set({ format: e.target.value as BroadcastFormat })} className="h-9 rounded-[var(--radius-control)] border border-line-strong bg-surface-1 px-1.5 text-[14px] font-normal text-ink pointer-coarse:h-11 pointer-coarse:text-base">
                <option value="auto">{t("Fits its window")}</option>
                <option value="wide">{t("Wide")}</option>
                <option value="tall">{t("Vertical")}</option>
              </select>
            </label>
          </li>
        </ul>
        <ViewSwitch />
        {!canOpenPicture() && <p className="note">{t("On a computer, the controls have a page of their own that viewers don't see.")}</p>}
      </div>
      {/* Always in sight, also while the list scrolls. */}
      <button type="button" onClick={() => ask("end")} className="mt-2 mb-3 flex min-h-[50px] w-full shrink-0 items-center justify-center gap-2.5 rounded-[var(--radius-control)] border border-nogo bg-surface-1 px-4 text-base font-semibold text-nogo">
        <Square className="size-4" strokeWidth={2.6} aria-hidden />
        {t("End broadcast")}
      </button>
    </section>
  );
}
