"use client";

import { ChevronLeft, ChevronRight, LocateFixed, MapPin, Search, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useTimePrefs } from "@/hooks/use-time-prefs";
import type { WeatherAlert } from "@/lib/api/types";
import { airColors } from "@/lib/broadcast/kinds";
import { following, nearWarnings } from "@/lib/broadcast/lead";
import { airName, airTime, midnightOf, quietWords, type Nearby } from "@/lib/broadcast/model";
import { midnightWords } from "@/lib/midnight";
import { placeLines, warnedPlaces } from "@/lib/broadcast/places";
import { openEnded } from "@/lib/alert-when";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAirStore } from "@/store/air-store";
import { useAppStore } from "@/store/app-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { Toggle } from "../ui/toggle";
import { useAirShared } from "./air-shared";
import { Control, FIELD, Head } from "./control-bits";
import { useDeskUi } from "./desk-ui";

type T = ReturnType<typeof useT>;

const placesOf = (a: WeatherAlert, t: T, max: number, first?: string) => placeLines(warnedPlaces(a), t, { max, first })[0] ?? a.sender;
const untilOf = (a: WeatherAlert, zone: string | undefined, t: T) => {
  const end = Date.parse(a.ends ?? a.expires);
  return openEnded(a) || !Number.isFinite(end) ? null : midnightOf(end, end, zone, t) ? t("until {when}", { when: midnightWords(null, t.lang) }) : t("until {time}", { time: airTime(end, zone, t) });
};

/** The warnings to pick from: the place's own first, the most serious first, then the rest. */
export function useLeadList(): WeatherAlert[] {
  const warnings = useAirShared((s) => s.warnings);
  const { lat, lon } = useAppStore((s) => s.location);
  return useMemo(() => {
    const near = new Set(nearWarnings({ warnings, place: { lat, lon } }));
    return [...warnings.filter((w) => near.has(w)), ...warnings.filter((w) => !near.has(w))];
  }, [warnings, lat, lon]);
}

/** The next or previous warning leads, round and round. */
export function useStepLead(): { list: WeatherAlert[]; at: number; step: (by: 1 | -1) => void } {
  const list = useLeadList();
  const lead = useAirShared((s) => s.lead);
  const at = lead ? list.findIndex((w) => w.id === lead.id) : -1;
  const step = (by: 1 | -1) => {
    if (!list.length) return;
    const to = at < 0 ? (by > 0 ? 0 : list.length - 1) : (at + by + list.length) % list.length;
    useAirStore.getState().setPick({ id: list[to]!.id });
  };
  return { list, at, step };
}

/** The towns or counties alone: the state doesn't fit beside the arrows of a phone. */
const namesOf = (a: WeatherAlert, t: T, first?: string) => placeLines({ ...warnedPlaces(a), states: [] }, t, { max: 2, first })[0] ?? placesOf(a, t, 2, first);

const NO_WORD: Nearby = { warnings: 0, other: null, all: false, covered: "loading" };

/** What leads now, in its own color; or in words why nothing does. */
export function LeadCard({ className, compact = false, count }: { className?: string; compact?: boolean; count?: string }) {
  const t = useT();
  useTimePrefs();
  const { lead, state, nearby, scene, timeZone } = useAirShared();
  const pick = useAirStore((s) => s.pick);
  const onAir = useAirStore((s) => s.since != null);
  const held = useAirStore((s) => s.held);
  const shown = useBroadcastStore((s) => s.parts.lower);
  const place = useAppStore((s) => s.location.name);
  const box = cn("flex min-w-0 items-center justify-between gap-3 rounded-[var(--radius-control)] px-3.5 py-2", compact ? "min-h-[54px] gap-[10px] px-[12px] py-[3px]" : "min-h-[62px]", className);
  const town = t(place).split(",")[0]!;
  if (lead) {
    const { slab, ink } = airColors(lead);
    const until = untilOf(lead, timeZone, t);
    return (
      <div className={box} style={{ background: slab, color: ink }}>
        <div className="min-w-0">
          {/* On a phone's small card the name takes the lines it needs: cut, "Tornado W…" could be a watch. */}
          <p className={cn("font-[650]", compact ? "text-[15px] leading-[18px] break-words" : "truncate text-[17.5px] leading-6")}>{airName(lead, t)}</p>
          <p className={cn("truncate", compact ? "text-[13.5px] leading-[18px]" : "text-[14px] leading-5")}>{compact ? namesOf(lead, t, town) : placesOf(lead, t, 2, town)}</p>
        </div>
        <p className="shrink-0 text-right text-[13.5px] leading-[19px] font-semibold">
          {count ?? (
            <>
              {onAir && <span className="block">{held ? t("Comes next") : t("On air")}</span>}
              {until}
            </>
          )}
        </p>
      </div>
    );
  }
  const [title, line] = !shown
    ? [t("The warning box is switched off"), t("Switch on Warning to show one.")]
    : pick === "none" && state === "ready"
      ? [t("No warning, just the place"), town]
      : quietWords({ t, state: nearby ? state : "loading", scene: !!scene, nearby: nearby ?? NO_WORD }, scene ? t(scene) : town);
  return (
    <div className={cn(box, "border border-line-strong bg-surface-2 text-ink", state === "failed" && shown && "border-caution")} role="status">
      <div className="min-w-0">
        <p className={cn("truncate font-[650]", compact ? "text-[15px] leading-5" : "text-base leading-6")}>{title}</p>
        <p className={cn("text-[13.5px] leading-[18px] text-ink-2", nearby?.across ? "line-clamp-3" : "truncate")}>{line}</p>
      </div>
      {/* On a phone's narrow card, words that aren't about a number come first. */}
      {count && (!shown || pick === "none" || (state === "ready" && nearby?.all && !nearby.across)) && <p className="shrink-0 text-[13.5px] font-semibold text-ink-2">{count}</p>}
    </div>
  );
}

function WarningRow({ warning: w, leads, onPick }: { warning: WeatherAlert; leads: boolean; onPick: () => void }) {
  const t = useT();
  useTimePrefs();
  const zone = useAirShared((s) => s.timeZone);
  const until = untilOf(w, zone, t);
  return (
    <li>
      <button
        type="button"
        aria-pressed={leads}
        onClick={onPick}
        className={cn("grid min-h-[50px] w-full grid-cols-[14px_minmax(0,1fr)_auto] items-center gap-3 px-3.5 py-1.5 text-left hover:bg-surface-2 pointer-coarse:min-h-14", leads && "bg-surface-2 shadow-[inset_3px_0_0_var(--color-accent)]")}
      >
        <span aria-hidden className="size-3.5 border border-black/25" style={{ background: airColors(w).line }} />
        <span className="min-w-0">
          <span className="block text-[14.5px] leading-5 font-[650] text-pretty text-ink">{airName(w, t)}</span>
          <span className="block truncate text-[13px] leading-[18px] text-ink-2">{placesOf(w, t, 2)}</span>
        </span>
        <span className="text-right text-[13px] leading-[18px] font-semibold text-ink-2">{leads ? t("Leads") : until}</span>
      </button>
    </li>
  );
}

const pickWarning = (id: string) => useAirStore.getState().setPick({ id });

/** The most serious warning leads by itself, or the one someone picked. */
function LeadByItself() {
  const t = useT();
  const lead = useAirShared((s) => s.lead);
  const { pick, setPick } = useAirStore();
  return <Toggle label={t("Pick the most serious by itself")} checked={pick === "auto"} onChange={(on) => setPick(on ? "auto" : lead ? { id: lead.id } : "none")} />;
}

/** After the map was moved by hand: the way back to what leads. */
function BackToLead({ className }: { className?: string }) {
  const t = useT();
  const lead = useAirShared((s) => s.lead);
  const { pick, follow, scene, setFollow } = useAirStore();
  if (follow || scene || !(lead?.geometry || pick === "none")) return null;
  return (
    <button type="button" onClick={() => setFollow(true)} className={cn("flex min-h-9 w-full items-center gap-2 rounded-[var(--radius-control)] border border-line-strong bg-surface-1 px-3 text-left text-[13.5px] text-ink-2 hover:bg-surface-2 pointer-coarse:min-h-11", className)}>
      <LocateFixed className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{t("You moved the map.")}</span>
      <span className="font-semibold text-accent">{lead ? t("Back to the warning") : t("Back to the place")}</span>
    </button>
  );
}

function JustThePlace({ className }: { className?: string }) {
  const t = useT();
  const none = useAirStore((s) => s.pick === "none");
  return (
    <Control icon={none ? <Undo2 className="size-[18px] shrink-0" aria-hidden /> : <MapPin className="size-[18px] shrink-0" aria-hidden />} cap="0" on={none} onClick={toggleNoWarning} className={cn("w-full", className)}>
      {t("No warning, just the place")}
    </Control>
  );
}

/** "Lead with": what leads, the next few to pick, and the way to all of them. */
export function LeadControls({ rows = 3 }: { rows?: number }) {
  const t = useT();
  const { lead } = useAirShared();
  const list = useLeadList();
  const openPanel = useDeskUi((s) => s.openPanel);
  const others = list.filter((w) => w.id !== lead?.id).slice(0, rows);
  return (
    <section aria-labelledby="air-lead">
      <Head id="air-lead" title={t("Lead with")}>
        <LeadByItself />
      </Head>
      <LeadCard className="mt-1" />
      <BackToLead className="mt-2" />
      <ul className="mt-2 divide-y divide-line overflow-hidden rounded-[var(--radius-control)] border border-line-strong bg-surface-1">
        {others.map((w) => (
          <WarningRow key={w.id} warning={w} leads={false} onPick={() => pickWarning(w.id)} />
        ))}
        <li>
          <button type="button" onClick={() => openPanel("warnings")} className="flex min-h-[42px] w-full items-center gap-3 px-3.5 text-left text-[14.5px] font-semibold text-ink hover:bg-surface-2 pointer-coarse:min-h-12">
            <Search className="size-4 shrink-0 text-ink-2" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{list.length ? t.plural(list.length, "The only warning", "All {n} warnings") : t("Search the warnings")}</span>
            <ChevronRight className="size-4 shrink-0 text-ink-2" aria-hidden />
          </button>
        </li>
      </ul>
      <JustThePlace className="mt-2" />
    </section>
  );
}

export const toggleNoWarning = () => useAirStore.getState().setPick(useAirStore.getState().pick === "none" ? "auto" : "none");

/** Every warning in the U.S., to search and pick from. `whole`: in one window with the picture, where nothing else has the switch and the way back. */
export function WarningsPage({ whole = false }: { whole?: boolean }) {
  const t = useT();
  const { lead, state } = useAirShared();
  const list = useLeadList();
  const [term, setTerm] = useState("");
  const words = term.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length
    ? list.filter((w) => {
        const says = `${airName(w, t)} ${w.event} ${placeLines(warnedPlaces(w), t, { max: 40, short: true }).join(" ")} ${w.areaDesc} ${w.sender}`.toLowerCase();
        return words.every((x) => says.includes(x));
      })
    : list;
  const now = lead ? following(lead.id, list)?.id : null;
  return (
    <div className="space-y-3">
      {whole && (
        <div className="space-y-2">
          <LeadByItself />
          <BackToLead />
          <JustThePlace />
        </div>
      )}
      <input className={FIELD} type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t("A kind, county, town or state")} aria-label={t("Search the warnings")} />
      {found.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-control)] border border-line-strong bg-surface-1">
          {found.map((w) => (
            <WarningRow key={w.id} warning={w} leads={w.id === now} onPick={() => pickWarning(w.id)} />
          ))}
        </ul>
      ) : (
        <p role="status" className="note">
          {state === "loading" ? t("Warnings are loading") : state === "failed" ? t("Warnings couldn't be loaded") : words.length ? t("No warning matches that.") : t("No tornado, severe thunderstorm or flash flood warnings in the U.S. right now.")}
        </p>
      )}
      <p className="note">{t("A watch or another kind of alert can lead too: click it on the map.")}</p>
    </div>
  );
}

/** On a phone: the warning that leads, with an arrow to either side. */
export function LeadStepper() {
  const t = useT();
  const { list, at, step } = useStepLead();
  const openPanel = useDeskUi((s) => s.openPanel);
  const arrow = "grid h-[54px] w-[46px] shrink-0 place-items-center rounded-[var(--radius-control)] border border-line-strong bg-surface-1 text-ink disabled:opacity-45";
  return (
    <div className="flex items-center gap-[7px]">
      <button type="button" className={arrow} disabled={!list.length} aria-label={t("Previous warning")} onClick={() => step(-1)}>
        <ChevronLeft className="size-6" aria-hidden />
      </button>
      {/* The card is the way to all of them. */}
      <button type="button" aria-haspopup="true" onClick={() => openPanel("warnings")} className="block min-w-0 flex-1 text-left">
        <LeadCard compact count={list.length ? (at >= 0 ? t("{n} of {total}", { n: at + 1, total: list.length }) : t("{n} in all", { n: list.length })) : undefined} />
      </button>
      <button type="button" className={arrow} disabled={!list.length} aria-label={t("Next warning")} onClick={() => step(1)}>
        <ChevronRight className="size-6" aria-hidden />
      </button>
    </div>
  );
}
