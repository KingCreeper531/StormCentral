"use client";

import { ChevronDown, PictureInPicture2, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/use-t";
import { PRO_PRODUCT_IDS, PRO_PRODUCTS, productUsable, SAT_LATENCY_MS, type ProProduct, type ProProductId } from "@/lib/pro/products";
import { frameAt, syncTime } from "@/lib/pro/sync";
import { PALETTE_SCALES } from "@/lib/pro/palettes";
import { SRV_SOURCES, type ResolvedSrvMotion, type SrvSource } from "@/lib/pro/storm-tools";
import { useAppStore } from "@/store/app-store";
import { useProStore, type PaneConfig } from "@/store/pro-store";
import { cn } from "@/lib/utils";
import type { TiltPrefix } from "@/lib/radar/products";
import { Toggle } from "../ui/misc";
import { RingOptions } from "../radar/ring-options";
import { ColourTablePicker } from "./colour-table";
import type { PaneFeed } from "./frame-sources";
import { usePro } from "./pro-context";

const GROUPS: ProProduct["group"][] = ["Radar (site)", "Radar (volume)", "Radar (national)", "Radar (other countries)", "Satellite"];

/** The listed angle closest to `v` (or `v` itself when there's no list yet). */
const nearest = (list: readonly number[], v: number) => (list.length ? list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)) : v);

const zulu = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getUTCHours()).padStart(2, "0")}${String(d.getUTCMinutes()).padStart(2, "0")}Z`;
};

const SOURCE_LABEL: Record<SrvSource, string> = {
  auto: "Automatic",
  cells: "Storm cells' average",
  vector: "Storm vector",
  warning: "Selected warning",
  typed: "Typed in",
};

const INPUT = "mt-1 h-8 w-full rounded-[var(--radius-control)] border border-line bg-surface-2 px-2 text-[12px] text-ink outline-none focus:border-accent";

/**
 * The storm motion Level II storm-relative velocity takes out (shared by
 * every SRV panel): where it comes from, the typed-in one, and the one in use.
 */
function SrvMotionControl({ srv }: { srv: ResolvedSrvMotion | null }) {
  const t = useT();
  const setting = useProStore((s) => s.srvMotion);
  const setMotion = useProStore((s) => s.setSrvMotion);
  const drawn = useProStore((s) => !!s.vector?.b);
  const setTool = useProStore((s) => s.setTool);
  // A vector has to be drawn and a warning clicked first: picking one brings up the tool for it.
  const pickSource = (source: SrvSource) => {
    setMotion({ source });
    if (source === "vector" && !drawn) setTool("vector");
    if (source === "warning") setTool("inspect");
  };
  const waitsFor =
    srv?.source === setting.source
      ? null
      : setting.source === "vector"
        ? t("Click a storm in a panel, step the loop a few frames and click it again.")
        : setting.source === "warning"
          ? t("Click a warning in a panel to use its motion.")
          : null;
  const num = (v: string, key: "fromDeg" | "speedKt") => {
    if (v.trim() !== "" && Number.isFinite(Number(v))) setMotion({ [key]: Number(v) });
  };
  return (
    <div>
      <label className="block">
        <span className="label">{t("Storm motion")}</span>
        <select value={setting.source} onChange={(e) => pickSource(e.target.value as SrvSource)} className={INPUT}>
          {SRV_SOURCES.map((x) => (
            <option key={x} value={x}>
              {t(SOURCE_LABEL[x])}
            </option>
          ))}
        </select>
      </label>
      {setting.source === "typed" && (
        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
          <label className="block">
            <span className="text-[11px] text-ink-2">{t("From (°)")}</span>
            <input type="number" min={0} max={359} step={1} value={setting.fromDeg} onChange={(e) => num(e.target.value, "fromDeg")} className={cn(INPUT, "font-mono")} />
          </label>
          <label className="block">
            <span className="text-[11px] text-ink-2">{t("Speed (kt)")}</span>
            <input type="number" min={0} max={150} step={1} value={setting.speedKt} onChange={(e) => num(e.target.value, "speedKt")} className={cn(INPUT, "font-mono")} />
          </label>
        </div>
      )}
      {waitsFor && (
        <p className="mt-1 text-[11px] text-ink">
          {waitsFor} {srv && t("Until then the automatic one stays.")}
        </p>
      )}
      <p className="mt-1 text-[11px] text-ink-2">
        {srv
          ? t("In use: from {dir}° at {speed} kt ({source}).", {
              dir: String(Math.round((srv.towardDeg + 180) % 360) % 360).padStart(3, "0"),
              speed: Math.round(srv.speedKt),
              source: t(SOURCE_LABEL[srv.source]),
            })
          : t("None yet: turn on storm cells, draw a storm vector, select a warning or type one in.")}
      </p>
    </div>
  );
}

/**
 * The frame time shown in a pane, updated straight from the loop clock (a
 * text-node write, not a render).
 */
function FrameClock({ feed, satellite }: { feed: PaneFeed; satellite: boolean }) {
  const { sync } = usePro();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const times = feed.frames.map((f) => f.time);
    const write = () => {
      if (!ref.current) return;
      const i = frameAt(times, syncTime(sync.getState()));
      // Satellite frames are stamped with the loop time they stand in for; show the scan time.
      ref.current.textContent = i < 0 ? "----Z" : zulu(times[i]! - (satellite ? SAT_LATENCY_MS : 0));
    };
    write();
    return sync.subscribe((s, prev) => {
      if (s.index !== prev.index || s.timeline !== prev.timeline) write();
    });
  }, [feed.frames, sync, satellite]);
  return <span ref={ref} className="font-mono tabular-nums" />;
}

export function PaneHeader({
  config,
  n,
  feed,
  basis,
  compact,
  volume,
  srv,
  onPopOut,
}: {
  config: PaneConfig;
  n: number;
  feed: PaneFeed;
  basis: boolean;
  compact: boolean;
  /** Level II products allowed on this device. */
  volume: boolean;
  /** The storm motion Level II storm-relative velocity takes out. */
  srv: ResolvedSrvMotion | null;
  /** Move this panel to a window of its own (another monitor). */
  onPopOut?: () => void;
}) {
  const t = useT();
  const setPane = useProStore((s) => s.setPane);
  const dealias = useProStore((s) => s.dealias);
  const setDealias = useProStore((s) => s.setDealias);
  const radar = useAppStore((s) => s.radar);
  const setRadar = useAppStore((s) => s.setRadar);
  const def = PRO_PRODUCTS[config.product];
  const set = (patch: Partial<Omit<PaneConfig, "id">>) => setPane(config.id, patch);

  return (
    <div className="pointer-events-none absolute inset-x-1.5 top-1.5 z-10 flex items-start gap-1.5">
      <div className="pointer-events-auto flex min-w-0 items-center gap-1.5 overflow-x-clip rounded-[var(--radius-control)] border border-line bg-canvas/85 py-0.5 pr-1 pl-1.5 text-[11px] backdrop-blur-sm pointer-coarse:h-[46px] pointer-coarse:py-0 pointer-coarse:text-[12px]">
        <span className="shrink-0 font-semibold text-ink-2">P{n}</span>
        {/* The product's code always shows whole; its name joins it when the panel has room. The menu itself lies on top, unseen. */}
        <span className="relative flex shrink-0 items-center gap-1 self-stretch rounded-[3px] font-medium @min-[23rem]:min-w-0 @min-[23rem]:shrink text-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent">
          <span className="shrink-0">{def.short}</span>
          <span className="hidden min-w-0 truncate font-normal text-ink-2 @min-[23rem]:block">{t(def.label)}</span>
          <ChevronDown className="size-3 shrink-0 text-ink-2" aria-hidden />
          <select
            data-tour="pane-product"
            aria-label={t("Product for panel {n}", { n })}
            title={t(def.label)}
            value={config.product}
            onChange={(e) => set({ product: e.target.value as ProProductId })}
            className="absolute inset-0 w-full cursor-pointer opacity-0"
          >
            {GROUPS.map((g) => (
              <optgroup key={g} label={t(g)}>
                {PRO_PRODUCT_IDS.filter((id) => PRO_PRODUCTS[id].group === g && productUsable(id, { volume })).map((id) => (
                  <option key={id} value={id} title={PRO_PRODUCTS[id].hint ? t(PRO_PRODUCTS[id].hint!) : undefined}>
                    {PRO_PRODUCTS[id].short}: {t(PRO_PRODUCTS[id].label)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </span>
        {feed.tilts.length > 1 && (
          <select
            data-tour="pane-tilt"
            aria-label={t("Elevation tilt")}
            value={feed.tilt?.prefix ?? config.tilt}
            onChange={(e) => set({ tilt: e.target.value as TiltPrefix })}
            className="shrink-0 self-stretch rounded-[3px] bg-transparent font-mono text-ink-2"
          >
            {feed.tilts.map((x) => (
              <option key={x.prefix} value={x.prefix}>
                {x.angle}°
              </option>
            ))}
          </select>
        )}
        {def.kind === "l2" && (
          <select
            data-tour="pane-tilt"
            aria-label={t("Elevation tilt")}
            value={String(nearest(feed.elevations ?? [], config.elev))}
            onChange={(e) => set({ elev: Number(e.target.value) })}
            className="shrink-0 self-stretch rounded-[3px] bg-transparent font-mono text-ink-2"
          >
            {(feed.elevations?.length ? feed.elevations : [config.elev]).map((a) => (
              <option key={a} value={String(a)}>
                {a.toFixed(1)}°
              </option>
            ))}
          </select>
        )}
        <span className="shrink-0 text-ink-2">
          <FrameClock feed={feed} satellite={def.kind === "gibs" || def.kind === "nowcoast"} />
        </span>
        {basis && (
          <span data-tour="pane-basis" title={t("Time basis: the loop steps through this panel's scan times")} className="shrink-0 rounded-sm bg-surface-3 px-1 font-mono text-[10px] text-ink">
            TB
          </span>
        )}
      </div>
      {onPopOut && (
        <button
          type="button"
          data-tour="pane-popout"
          onClick={onPopOut}
          aria-label={t("Open panel {n} in a new window", { n })}
          title={t("Open panel {n} in a new window", { n })}
          className="pointer-events-auto ml-auto grid size-7 shrink-0 place-items-center pointer-coarse:size-11 rounded-[var(--radius-control)] border border-line bg-canvas/85 text-ink-2 backdrop-blur-sm hover:text-ink"
        >
          <PictureInPicture2 className="size-3.5" aria-hidden />
        </button>
      )}
      <details className={cn("group pointer-events-auto relative shrink-0", !onPopOut && "ml-auto")}>
        <summary
          data-tour="pane-settings"
          aria-label={t("Panel {n} settings", { n })}
          title={t("Panel {n} settings", { n })}
          className="grid size-7 pointer-coarse:size-11 cursor-pointer list-none place-items-center rounded-[var(--radius-control)] border border-line bg-canvas/85 text-ink-2 backdrop-blur-sm hover:text-ink [&::-webkit-details-marker]:hidden"
        >
          <SlidersHorizontal className="size-3.5" aria-hidden />
        </summary>
        <div className="absolute top-8 right-0 max-h-[calc(100cqh-2.875rem)] w-56 pointer-coarse:top-12 pointer-coarse:max-h-[calc(100cqh-4rem)] space-y-3 overflow-y-auto rounded-[var(--radius-control)] border border-line bg-surface-1 p-3 text-[12px] shadow-xl">
          {def.hint && <p className="text-[11px] text-ink-2">{t(def.hint)}</p>}
          <label className="block">
            <span className="label">{t("Opacity")}</span>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={Math.round(config.opacity * 100)}
              onChange={(e) => set({ opacity: Number(e.target.value) / 100 })}
              className="mt-1 w-full accent-[var(--color-accent)]"
            />
          </label>
          {feed.decoded && feed.scaleId && PALETTE_SCALES.includes(feed.scaleId) && <ColourTablePicker scaleId={feed.scaleId} />}
          {def.kind === "l2" && def.derive === "srv" && <SrvMotionControl srv={srv} />}
          {feed.decoded && feed.scaleId && feed.scaleId !== "hc" && (
            <div>
              <Toggle label={t("Max value trail")} checked={config.trail} onChange={(v) => set({ trail: v })} />
              <p className="text-[11px] text-ink-2">
                {t("Each spot keeps its highest value over the loop (the strongest either way for velocity and NROT), so rotation and hail cores leave tracks. Starts over when the site, product or tilt changes.")}
              </p>
            </div>
          )}
          {feed.dealias && (
            <div>
              <Toggle label={t("Dealias velocity")} checked={dealias} onChange={setDealias} />
              <p className="text-[11px] text-ink-2">{t("Unfolds winds faster than the radar's Nyquist velocity, which otherwise show in the opposite color. Applies to every Level II velocity panel.")}</p>
            </div>
          )}
          <Toggle label={t("Warnings")} checked={config.warnings} onChange={(v) => set({ warnings: v })} />
          <Toggle label={t("Storm cells")} checked={config.cells} onChange={(v) => set({ cells: v })} />
          <Toggle label={t("Satellite map (no clouds)")} checked={config.satelliteMap} onChange={(v) => set({ satelliteMap: v })} />
          <Toggle label={t("Range rings")} checked={config.rings} onChange={(v) => set({ rings: v })} />
          {config.rings && (
            <RingOptions settings={radar} onChange={setRadar}>
              {t("The same in every panel and on the radar map.")}
            </RingOptions>
          )}
          <p className={cn("text-[11px] text-ink-2", compact && "pt-1")}>{feed.source || t("Loading")}</p>
        </div>
      </details>
    </div>
  );
}
