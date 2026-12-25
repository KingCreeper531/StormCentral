"use client";

import { ArrowDown, ArrowUp, GripVertical, ImageUp, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { looksLikeWarning, stationPlate } from "@/lib/broadcast/kinds";
import { DEFAULT_LOOK, DEFAULT_TAGLINE, type BoxPlace, type BroadcastLook, type LowerSize, type PlateStyle, type TickerMode, type TickerSpeed } from "@/lib/broadcast/look";
import { isDefault, LOWER_KEYS, TICKER_KEYS } from "@/lib/broadcast/look-keys";
import { useT } from "@/lib/i18n/use-t";
import { logoFromFile } from "@/lib/broadcast/logo";
import { DEFAULT_ACCENT, MAX_SCENES, TOUR_SECONDS, useBroadcastStore, type BroadcastScene } from "@/store/broadcast-store";
import { useAirStore } from "@/store/air-store";
import { Button, IconButton } from "../ui/button";
import { Toggle } from "../ui/toggle";
import { Segmented, type SegmentOption } from "../ui/segmented";
import { StationLogo } from "./air-graphics";
import { Choice, Control, Field, FIELD, Head, LABEL } from "./control-bits";
import { useTall } from "./picture-window";
import { useSaveScene, ScenePicture } from "./scene-controls";
import { useStudioMaybe } from "./studio";

const HEX = /^#?[0-9a-f]{6}$/i;

/** A color to pick or type. `fallback`: what it is while none was chosen. */
export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  const t = useT();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="min-w-0">
      <span aria-hidden className={LABEL}>
        {label}
      </span>
      <div className="flex h-10 items-center gap-2 rounded-[var(--radius-control)] border border-line-strong bg-surface-1 pr-2 pl-2 focus-within:border-accent focus-within:shadow-[inset_0_0_0_1px_var(--color-accent)] pointer-coarse:h-11">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className="size-7 shrink-0 cursor-pointer rounded-[4px] border border-black/25 bg-transparent p-0 [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0" />
        <input
          type="text"
          value={draft ?? value}
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
          aria-label={t("{label}, as a code", { label })}
          onChange={(e) => {
            const v = e.target.value.trim();
            setDraft(v);
            if (HEX.test(v)) onChange(`#${v.replace("#", "").toLowerCase()}`);
          }}
          onBlur={() => setDraft(null)}
          className="w-full min-w-0 bg-transparent text-[14px] text-ink outline-none"
        />
      </div>
    </div>
  );
}

type ColorKey = { [K in keyof BroadcastLook]: BroadcastLook[K] extends string | null ? K : never }[keyof BroadcastLook];
function LookColor({ k, label, none = "" }: { k: ColorKey; label: string; /** What it is while none was chosen. */ none?: string }) {
  const value = useBroadcastStore((s) => s.look[k]) as string | null;
  const setLook = useBroadcastStore((s) => s.setLook);
  return <ColorField label={label} value={value ?? none} onChange={(hex) => setLook({ [k]: hex })} />;
}

function Pick<T extends string | number>({ label, options, value, onChange }: { label: string; options: SegmentOption<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <Choice label={label}>
      <Segmented<T> stretch ariaLabel={label} options={options} value={value} onChange={onChange} />
    </Choice>
  );
}

/** Back to how a page's settings come; only there once something differs. */
export function LookReset({ page }: { page: "warning" | "ticker" }) {
  const t = useT();
  const keys = page === "warning" ? LOWER_KEYS : TICKER_KEYS;
  const look = useBroadcastStore((s) => s.look);
  const resetLook = useBroadcastStore((s) => s.resetLook);
  if (isDefault(look, keys)) return null;
  return (
    <Button size="sm" variant="ghost" className="text-accent hover:text-accent" onClick={() => resetLook(keys)}>
      {t("Reset")}
    </Button>
  );
}

/** "Warning or place": the box over the map. */
export function WarningLookPage() {
  const t = useT();
  const look = useBroadcastStore((s) => s.look);
  const accent = useBroadcastStore((s) => s.accent);
  const setLook = useBroadcastStore((s) => s.setLook);
  const shown = useBroadcastStore((s) => s.parts.lower);
  const setPart = useBroadcastStore((s) => s.setPart);
  const tall = useTall();
  const solid = Math.round(look.lowerOpacity * 100);
  return (
    <div className="space-y-3.5">
      <p className="note">{t("A warning keeps its own name, color and end time. These are for when no warning leads.")}</p>
      {!shown && <Toggle label={t("This box is switched off. Show it")} checked={false} onChange={() => setPart("lower", true)} />}
      <div>
        <Field label={t("Title")}>
          <input className={FIELD} value={look.lowerTitle} maxLength={60} onChange={(e) => setLook({ lowerTitle: e.target.value })} placeholder={t("The place on the map")} />
        </Field>
        {look.lowerTitle.trim() && <p className="note mt-1">{t("A scene's name takes its place while the scene is on.")}</p>}
      </div>
      <Field label={t("Second line")}>
        <input className={FIELD} value={look.lowerSubtitle} maxLength={80} onChange={(e) => setLook({ lowerSubtitle: e.target.value })} placeholder={t("Warnings for that place")} />
      </Field>
      <div className="grid grid-cols-3 gap-2.5">
        <LookColor k="lowerColor" label={t("Bar")} none={accent} />
        <LookColor k="lowerBg" label={t("Background")} />
        <LookColor k="lowerText" label={t("Letters")} />
      </div>
      <Field
        label={
          <span className="flex justify-between">
            {t("How solid")} <span className="font-semibold text-ink tabular">{solid}%</span>
          </span>
        }
      >
        <input type="range" min={40} max={100} step={5} value={solid} onChange={(e) => setLook({ lowerOpacity: Number(e.target.value) / 100 })} className="h-8 w-full accent-[var(--color-accent)] pointer-coarse:h-11" />
      </Field>
      <Pick<LowerSize>
        label={t("Size, also for warnings")}
        value={look.lowerSize}
        onChange={(lowerSize) => setLook({ lowerSize })}
        options={[
          { value: "s", label: t("Small") },
          { value: "m", label: t("Medium") },
          { value: "l", label: t("Large") },
        ]}
      />
      {tall && <p className="note">{t("A vertical picture has the box at the top, from side to side. The rest of this page is for a wide one.")}</p>}
      <Pick<"wide" | "narrow">
        label={t("Width")}
        value={look.lowerCompact ? "narrow" : "wide"}
        onChange={(v) => setLook({ lowerCompact: v === "narrow" })}
        options={[
          { value: "wide", label: t("As wide as it needs") },
          { value: "narrow", label: t("Narrow, on the left") },
        ]}
      />
      <Pick<BoxPlace>
        label={t("Where it sits")}
        value={look.boxAt}
        onChange={(boxAt) => setLook({ boxAt })}
        options={[
          { value: "auto", label: t("Moves off the storm") },
          { value: "bottom", label: t("Bottom") },
          { value: "top", label: t("Top") },
        ]}
      />
      <Toggle label={t("Square corners")} checked={look.lowerSquare} onChange={(lowerSquare) => setLook({ lowerSquare })} />
    </div>
  );
}

/** "Ticker": the warnings that take turns, and a message of one's own. */
export function TickerPage() {
  const t = useT();
  const look = useBroadcastStore((s) => s.look);
  const setLook = useBroadcastStore((s) => s.setLook);
  const shown = useBroadcastStore((s) => s.parts.ticker);
  const setPart = useBroadcastStore((s) => s.setPart);
  const scrolls = look.tickerMode === "scroll";
  return (
    <div className="space-y-3.5">
      <p className="note">{scrolls ? t("All the warnings run past, one after the other.") : t("Shows one warning at a time, then the next.")}</p>
      {!shown && <Toggle label={t("The ticker is switched off. Show it")} checked={false} onChange={() => setPart("ticker", true)} />}
      <Field label={t("Your message, up to 140 letters")}>
        <input className={FIELD} value={look.tickerMessage} maxLength={140} onChange={(e) => setLook({ tickerMessage: e.target.value })} placeholder={t("New video every Friday")} />
      </Field>
      <Field label={t("Label")}>
        <input className={FIELD} value={look.tickerLabel} maxLength={24} onChange={(e) => setLook({ tickerLabel: e.target.value })} placeholder={t("U.S. warnings")} />
      </Field>
      <div className="grid grid-cols-3 gap-2.5">
        <LookColor k="tickerLabelColor" label={t("Label")} none="#c3cee1" />
        <LookColor k="tickerBg" label={t("Background")} />
        <LookColor k="tickerText" label={t("Letters")} />
      </div>
      <Pick<TickerMode>
        label={t("How it moves")}
        value={look.tickerMode}
        onChange={(tickerMode) => setLook({ tickerMode })}
        options={[
          { value: "one", label: t("One at a time") },
          { value: "scroll", label: t("Scrolls") },
        ]}
      />
      <Pick<TickerSpeed>
        label={scrolls ? t("How fast it scrolls") : t("How long each one stays")}
        value={look.tickerSpeed}
        onChange={(tickerSpeed) => setLook({ tickerSpeed })}
        options={[
          { value: "slow", label: scrolls ? t("Slow") : t("Long") },
          { value: "normal", label: t("Normal") },
          { value: "fast", label: scrolls ? t("Fast") : t("Short") },
        ]}
      />
      <div>
        <Toggle label={t("Larger letters")} checked={look.tickerLarge} onChange={(tickerLarge) => setLook({ tickerLarge })} />
        <Toggle label={t("Short codes: TOR, SVR, FFW")} checked={look.tickerCodes} onChange={(tickerCodes) => setLook({ tickerCodes })} />
        <Toggle label={t("Show my message on quiet days")} checked={look.tickerQuiet} onChange={(tickerQuiet) => setLook({ tickerQuiet })} />
      </div>
    </div>
  );
}

/** The scenes in their order, their names, and how long a tour stays on each. */
export function ScenesPage() {
  const t = useT();
  const scenes = useBroadcastStore((s) => s.scenes);
  const seconds = useBroadcastStore((s) => s.tourSeconds);
  const set = useBroadcastStore((s) => s.set);
  const moveScene = useBroadcastStore((s) => s.moveScene);
  const named = useBroadcastStore((s) => s.parts.lower);
  const list = useRef<HTMLUListElement>(null);
  const studio = useStudioMaybe();
  return (
    <div className="space-y-3.5">
      <p className="note">
        {!studio ? t("Scenes belong to the radar map. Switch back to it to save or show them.") : scenes.length ? t("Drag to change the order. Keys 1 to 9 pick a scene.") : t("A scene is a view of the map you can come back to with one press.")}
        {studio && scenes.length > 0 && !named && ` ${t("Warning is switched off, so they change the map without a name.")}`}
      </p>
      {scenes.length > 0 && (
        <ul ref={list} className="divide-y divide-line border-y border-line">
          {scenes.map((s, i) => (
            <SceneRow
              key={s.id}
              scene={s}
              at={i}
              last={i === scenes.length - 1}
              onDrag={(y) => {
                const box = list.current?.getBoundingClientRect();
                if (box) moveScene(s.id, Math.max(0, Math.min(scenes.length - 1, Math.floor(((y - box.top) / box.height) * scenes.length))));
              }}
            />
          ))}
        </ul>
      )}
      {studio && <SaveView />}
      <Pick<number> label={t("The tour stays on each scene for")} value={seconds} onChange={(tourSeconds) => set({ tourSeconds })} options={TOUR_SECONDS.map((n) => ({ value: n, label: t("{n} s", { n }) }))} />
    </div>
  );
}

function SaveView() {
  const t = useT();
  const { save, full } = useSaveScene();
  return (
    <Control icon={<Plus className="size-[18px] shrink-0" aria-hidden />} disabled={full} onClick={save} className="w-full">
      {full ? t("Twelve scenes are the most. Delete one first.") : t("Save the view on the map now")}
    </Control>
  );
}

function SceneRow({ scene, at, last, onDrag }: { scene: BroadcastScene; at: number; last: boolean; onDrag: (y: number) => void }) {
  const t = useT();
  const { renameScene, moveScene, removeScene } = useBroadcastStore();
  const goScene = useAirStore((s) => s.goScene);
  const on = useAirStore((s) => s.scene === scene.id);
  const { name } = scene;
  return (
    <li className="flex items-center gap-1.5 bg-surface-1 py-1.5">
      <span
        aria-hidden
        className="grid h-9 w-6 shrink-0 cursor-grab touch-none place-items-center text-ink-3 active:cursor-grabbing"
        onPointerDown={(e) => {
          if (e.button === 0) e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && onDrag(e.clientY)}
      >
        <GripVertical className="size-[18px]" />
      </span>
      <button type="button" aria-label={t("Show {name}", { name })} aria-pressed={on} title={t("Show {name}", { name })} onClick={() => goScene(scene.id)} className="w-[70px] shrink-0">
        <ScenePicture scene={scene} className={on ? "shadow-[0_0_0_2px_var(--color-accent)]" : "shadow-[0_0_0_1px_var(--color-line-strong)]"} />
      </button>
      <input className={FIELD} value={name} maxLength={40} aria-label={t("Name of scene {n}", { n: at + 1 })} onChange={(e) => renameScene(scene.id, e.target.value)} onBlur={(e) => !e.target.value.trim() && renameScene(scene.id, t("Scene {n}", { n: at + 1 }))} />
      <span className="flex shrink-0">
        <IconButton size="sm" label={t("Move {name} up", { name })} disabled={at === 0} onClick={() => moveScene(scene.id, at - 1)}>
          <ArrowUp className="size-4" aria-hidden />
        </IconButton>
        <IconButton size="sm" label={t("Move {name} down", { name })} disabled={last} onClick={() => moveScene(scene.id, at + 1)}>
          <ArrowDown className="size-4" aria-hidden />
        </IconButton>
        <IconButton size="sm" label={t("Delete {name}", { name })} onClick={() => removeScene(scene.id)}>
          <Trash2 className="size-4" aria-hidden />
        </IconButton>
      </span>
    </li>
  );
}

/** The station's name, logo and color. */
export function StationControls() {
  const t = useT();
  const s = useBroadcastStore();
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    try {
      s.set({ logo: await logoFromFile(f) });
    } catch (err) {
      setError(err instanceof Error && err.message === "not-an-image" ? t("Pick a PNG, JPEG, WebP or GIF image.") : t("That image couldn't be used. Try a smaller one."));
    } finally {
      if (file.current) file.current.value = "";
    }
  };
  const thin = looksLikeWarning(s.accent);
  return (
    <section aria-labelledby="air-station">
      <Head id="air-station" title={t("Station")}>
        <Toggle label={t("Show it")} checked={s.parts.bug} onChange={(on) => s.setPart("bug", on)} />
      </Head>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        {/* On its plate, as on the picture: a white logo wouldn't show on this page's own white. */}
        <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-[var(--radius-control)] border border-line-strong" style={{ background: stationPlate(s.accent, s.look.plate).fill }}>
          <StationLogo className="size-12 object-contain" />
        </span>
        <Control icon={<ImageUp className="size-[18px] shrink-0" aria-hidden />} onClick={() => file.current?.click()}>
          {t("Upload a logo")}
        </Control>
        {s.logo && (
          <Button variant="ghost" size="sm" onClick={() => s.set({ logo: null })}>
            {t("Use the app icon")}
          </Button>
        )}
        <p className="note min-w-[9rem] flex-1">{t("Square works best. It stays on this device.")}</p>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-caution">
          {error}
        </p>
      )}
      <div className="mt-2.5 grid grid-cols-2 gap-3">
        <Field label={t("Name")}>
          <input id="air-station-name" className={FIELD} value={s.name} maxLength={40} onChange={(e) => s.set({ name: e.target.value })} placeholder="Storm Central" />
        </Field>
        <Field label={t("Tag line")}>
          <input className={FIELD} value={s.tagline === DEFAULT_TAGLINE ? t(DEFAULT_TAGLINE) : s.tagline} maxLength={60} onChange={(e) => s.set({ tagline: e.target.value })} placeholder={t(DEFAULT_TAGLINE)} />
        </Field>
        <ColorField label={t("Color")} value={s.accent} onChange={(accent) => s.set({ accent })} />
        <Pick<PlateStyle>
          label={t("Where it goes")}
          value={thin ? "line" : s.look.plate}
          onChange={(plate) => s.setLook({ plate })}
          options={[
            { value: "full", label: t("Whole plate"), disabled: thin },
            { value: "line", label: t("Thin line") },
          ]}
        />
      </div>
      <p className="note mt-1.5">
        {t("Lettering turns dark or white by itself. Strong reds and oranges are always a thin line, because they mean a warning.")}
        {(s.accent !== DEFAULT_ACCENT || s.look.plate !== DEFAULT_LOOK.plate) && (
          <button type="button" className="ml-1.5 font-semibold text-accent hover:underline" onClick={() => (s.set({ accent: DEFAULT_ACCENT }), s.setLook({ plate: DEFAULT_LOOK.plate }))}>
            {t("Reset the color")}
          </button>
        )}
      </p>
    </section>
  );
}

export const scenesNote = (n: number, seconds: number, t: ReturnType<typeof useT>) =>
  n ? t.plural(n, "{n} scene, {s} seconds on a tour", "{n} scenes, {s} seconds each", { s: seconds }) : t("None saved yet");
export { MAX_SCENES };
